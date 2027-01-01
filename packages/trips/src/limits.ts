import { MINUTE_MS } from "./sydney-time";

/** One part of a journey. */
interface Leg {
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

const minutes = ({ arrives, departs }: Pick<Leg, "arrives" | "departs">) =>
	(arrives - departs) / MINUTE_MS;

/** Whether a journey stays within the rider's limits. */
export const isWithin = (
	legs: readonly Omit<Leg, "from" | "to">[],
	{ intercity, longestWalk, shortestChange }: Limits
): boolean => {
	let ready: number | undefined;
	for (const leg of legs) {
		if (leg.mode === "walk") {
			if (minutes(leg) > longestWalk) {
				return false;
			}
			if (ready !== undefined) {
				ready += leg.arrives - leg.departs;
			}
			continue;
		}
		const isTooTight =
			ready !== undefined &&
			minutes({ arrives: leg.departs, departs: ready }) < shortestChange;
		if (isTooTight || (leg.mode === "intercity" && !intercity)) {
			return false;
		}
		ready = leg.arrives;
	}
	return true;
};

/**
 * Whether the app knows every station the rider would get on, off or change at.
 * Intercity trains run past the ones it has.
 */
export const isKnown = (
	legs: readonly Pick<Leg, "from" | "to">[],
	stations: ReadonlySet<string>
): boolean =>
	legs.every(({ from, to }) => stations.has(from) && stations.has(to));
