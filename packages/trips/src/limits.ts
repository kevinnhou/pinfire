import { MINUTE_MS, minuteOf } from "./sydney-time";

/** One part of a journey. */
export interface Leg {
	arrives: number;
	departs: number;
	/** TfNSW stop ID. */
	from: string;
	mode: "intercity" | "metro" | "train" | "walk";
	/** TfNSW stop ID. */
	to: string;
}

/** What the rider will put up with on the way. Times are in minutes. */
export interface Limits {
	intercity: boolean;
	/** The longest walk between two stations. 0 means none. */
	longestWalk: number;
	/** The least time to change, on top of any walk between stations. */
	shortestChange: number;
}

/** A change with less time than this is easy to miss, so riders hear of it. */
export const TIGHT_CHANGE_MINUTES = 5;

type TimedLeg = Omit<Leg, "from" | "to">;

interface Change<T> {
	/** When the rider can be there, including any walk from the previous train. */
	ready: number;
	/** The next service to board. */
	ride: T;
	/** Minutes to spare, going by the times the rider sees. */
	spare: number;
}

/**
 * Start walking as soon as the train arrives, even if the timetable puts the
 * wait first. Walks at either end keep their original times.
 */
export const connectionsOf = <T extends TimedLeg>(legs: readonly T[]) => {
	const changes: Change<T>[] = [];
	const lastRide = legs.reduce(
		(last, leg, index) => (leg.mode === "walk" ? last : index),
		-1
	);
	let ready: number | undefined;
	const timed = legs.map((leg, index) => {
		if (leg.mode === "walk") {
			if (ready === undefined || index > lastRide) {
				return leg;
			}
			const departs = ready;
			ready += leg.arrives - leg.departs;
			return { ...leg, arrives: ready, departs };
		}
		if (ready !== undefined) {
			changes.push({
				ready,
				ride: leg,
				spare: minuteOf(leg.departs) - minuteOf(ready),
			});
		}
		ready = leg.arrives;
		return leg;
	});
	return { changes, legs: timed };
};

export const tightChanges = <T extends TimedLeg>(legs: readonly T[]) =>
	connectionsOf(legs).changes.filter(
		({ spare }) => spare < TIGHT_CHANGE_MINUTES
	);

/**
 * Use the worst arrival across all tight changes. The caller must have a
 * result for each one, including Infinity when no onward service was found.
 */
export const arrivalIfChangeMissed = <T extends TimedLeg>(
	legs: readonly T[],
	arrivalAfterMissing: (ride: T) => number
): number | null => {
	const changes = tightChanges(legs);
	if (changes.length === 0) {
		return null;
	}
	return Math.max(...changes.map(({ ride }) => arrivalAfterMissing(ride)));
};

/** Which of the rider's limits a journey goes past. */
export const brokenLimits = (
	legs: readonly TimedLeg[],
	{ intercity, longestWalk, shortestChange }: Limits
): (keyof Limits)[] => {
	const broken: (keyof Limits)[] = [];
	if (!intercity && legs.some(({ mode }) => mode === "intercity")) {
		broken.push("intercity");
	}
	const isTooFar = ({ arrives, departs, mode }: TimedLeg) =>
		mode === "walk" && arrives - departs > longestWalk * MINUTE_MS;
	if (legs.some(isTooFar)) {
		broken.push("longestWalk");
	}
	const { changes } = connectionsOf(legs);
	if (changes.some(({ spare }) => spare < shortestChange)) {
		broken.push("shortestChange");
	}
	return broken;
};

/** Whether a journey stays within the rider's limits. */
export const isWithin = (legs: readonly TimedLeg[], limits: Limits): boolean =>
	brokenLimits(legs, limits).length === 0;

/**
 * Whether the app knows every station the rider would get on, off or change at.
 * Intercity trains run past the ones it has.
 */
export const isKnown = (
	legs: readonly Pick<Leg, "from" | "to">[],
	stations: ReadonlySet<string>
): boolean =>
	legs.every(({ from, to }) => stations.has(from) && stations.has(to));
