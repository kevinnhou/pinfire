/** Works out which train a trip comes down to, from the timetable. */
import {
	arrivalIfChangeMissed,
	isKnown,
	isWithin,
	tightChanges,
} from "@pinfire/trips/limits";
import type { UsualTrain } from "@pinfire/trips/suggest";
import { followUsual, suggest } from "@pinfire/trips/suggest";
import { fromSydney, MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";
import type { Trip } from "@pinfire/trips/trip";

import { STATION_DATA } from "../../data/stations.gen";
import { minuteOf } from "../clock";
import type { Journey, Ride, Walk } from "../journey";
import type { Settings } from "../settings";
import type { Find } from "./find-journeys";

/** A journey, and when the rider gets there if they miss a tight change. */
export interface Option extends Journey {
	/** The same for each ride after a tight change. Empty until looked up. */
	arrivalsIfMissed: ReadonlyMap<Ride | Walk, number>;
	/** At worst, if there's more than one. */
	arrivesIfChangeMissed: number | null;
}

/** The train to catch, and what the rider needs to know about it. */
export interface Plan extends UsualTrain<Option> {
	/** There's no backup because what leaves after it couldn't be looked up. */
	backupIsUnchecked: boolean;
	/**
	 * - `usual`: the train the rider always catches
	 * - `safe`: the one the app picked
	 * - `too-late`: the first there is, as none gets in on time
	 */
	pick: "safe" | "too-late" | "usual";
	/** The one they'd get without picking any. Nothing if a search for it failed. */
	suggested?: Option;
	/** The ones around it, one a minute, in order. */
	trains: Option[];
	/** The rider's usual train doesn't run on this day. */
	usualIsMissing: boolean;
}

/** No train, and whether that's down to the rider's own settings. */
export interface NoPlan {
	pick: "none";
	ruledOut: boolean;
}

export type PlannedTrip = Pick<Trip, "from" | "goal" | "to" | "usual">;

const DAY_MINUTES = 24 * 60;
/** How many trains to list before the safe one, and after it. */
const LISTED = { after: 3, before: 2 };

const STATIONS = new Set(STATION_DATA.stations.map(({ id }) => id));

const toOption = (journey: Journey): Option => ({
	...journey,
	arrivalsIfMissed: new Map(),
	arrivesIfChangeMissed: null,
});

const byArrival = (a: Journey, b: Journey) => a.arrives - b.arrives;
const byDeparture = (a: Journey, b: Journey) => a.departs - b.departs;

/** The usual train's moment closest to the trip's time, such as 8:12 that day. */
const momentOf = (usual: number, run: number) => {
	const clock = toSydney(run) / MINUTE_MS;
	const ahead = (((usual - clock) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
	const closest = ahead > DAY_MINUTES / 2 ? ahead - DAY_MINUTES : ahead;
	// By the clock, as the night may have an hour more or less.
	return fromSydney((clock + closest) * MINUTE_MS);
};

/** Long enough before a deadline to find the first train that misses it. */
const LOOK_BACK_MS = 2 * 60 * MINUTE_MS;

/** When to look from to see what comes after the last train in time. */
const searchAfter = (
	inTime: readonly Journey[],
	before: readonly Journey[],
	deadline: number
): number => {
	if (inTime.length > 0) {
		return Math.max(...inTime.map(({ departs }) => departs)) + MINUTE_MS;
	}
	if (before.length > 0) {
		// The rider's settings rule these out. Any that leave later get in late.
		const lengths = before.map(({ arrives, departs }) => arrives - departs);
		return deadline - Math.min(...lengths);
	}
	return deadline - LOOK_BACK_MS;
};

/** Where the answers come from, and which of them the rider would take. */
interface Timetable {
	/** Trains before this have gone. */
	earliest: number;
	find: Find;
	isUsable: (journey: Journey) => boolean;
	to: string;
}

/** When the rider gets there on the next one, if they miss a ride. */
const arrivalAfterMissing = async (
	ride: Ride,
	{ find, isUsable, to }: Timetable
): Promise<number> => {
	const next = await find({
		at: ride.departs + MINUTE_MS,
		from: ride.from,
		kind: "depart-around",
		to,
	});
	const arrivals = next
		.filter(
			(journey) =>
				isUsable(journey) && minuteOf(journey.departs) > minuteOf(ride.departs)
		)
		.map(({ arrives }) => arrives);
	return Math.min(Number.POSITIVE_INFINITY, ...arrivals);
};

/**
 * Looks up what missing a tight change means. If the search fails, it's left
 * unchecked, which the rule can tell.
 */
const checkChanges = async (
	option: Option,
	timetable: Timetable
): Promise<Option> => {
	const rides = tightChanges(option.legs).flatMap(({ ride }) =>
		ride.mode === "walk" ? [] : [ride]
	);
	if (rides.length === 0 || option.arrivesIfChangeMissed !== null) {
		return option;
	}
	try {
		const arrivals = new Map<Ride | Walk, number>(
			await Promise.all(
				rides.map(
					async (ride) =>
						[ride, await arrivalAfterMissing(ride, timetable)] as const
				)
			)
		);
		return {
			...option,
			arrivalsIfMissed: arrivals,
			arrivesIfChangeMissed: arrivalIfChangeMissed(
				option.legs,
				(ride) => arrivals.get(ride) ?? Number.POSITIVE_INFINITY
			),
		};
	} catch {
		return option;
	}
};

/** Journeys as they were found, and the ones the rider would take as options. */
interface Results {
	found: Journey[];
	/** Whether every search worked. The app can't pick a train without them all. */
	isWhole: boolean;
	options: Option[];
}

/** Every train around a deadline, and the ones just after the last in time. */
const searchArrivingBy = async (
	deadline: number,
	from: string,
	{ earliest, find, isUsable, to }: Timetable,
	check: (found: Journey[]) => Promise<Option[]>
): Promise<Results> => {
	const before = await find({ at: deadline, from, kind: "arrive-by", to });
	const inTime = before.filter(
		(journey) => journey.arrives <= deadline && isUsable(journey)
	);
	const searchLater = async () => {
		const at = Math.max(earliest, searchAfter(inTime, before, deadline));
		try {
			const after = await find({ at, from, kind: "depart-around", to });
			return { after, options: await check(after) };
		} catch {
			// The rider's own train may already be among the others.
			return null;
		}
	};
	// Each round of searches is a second the rider waits, so these share one.
	const [early, later] = await Promise.all([check(before), searchLater()]);
	return {
		found: [...before, ...(later?.after ?? [])],
		isWhole: later !== null,
		options: [...early, ...(later?.options ?? [])],
	};
};

/** With this many known after the usual train, its backup is there too. */
const ENOUGH_AFTER = 2;

/**
 * The rider's usual train and those after it, or null if the search fails.
 * Nothing if they're already among the options, so picking a listed train
 * doesn't keep the rider waiting.
 */
const searchFromUsual = async (
	{ from, to, usual }: PlannedTrip,
	run: number,
	options: readonly Option[],
	find: Find
): Promise<Journey[] | null> => {
	if (usual === undefined) {
		return [];
	}
	const at = momentOf(usual, run);
	const minutes = options.map(({ departs }) => minuteOf(departs));
	const after = minutes.filter((minute) => minute > minuteOf(at));
	if (minutes.includes(minuteOf(at)) && after.length >= ENOUGH_AFTER) {
		return [];
	}
	try {
		return await find({ at, from, kind: "depart-around", to });
	} catch {
		return null;
	}
};

/**
 * Searches as often as the trip needs: again just after the last train in time,
 * to see what missing it costs, from the rider's usual train, and from each
 * tight change that matters. Rejects if the timetable can't be reached. It
 * never suggests a train that left before `earliest`.
 */
export const planTrip = async (
	trip: PlannedTrip,
	run: number,
	settings: Settings,
	find: Find,
	earliest = 0
): Promise<NoPlan | Plan> => {
	const { from, goal, to, usual } = trip;
	const { kind } = goal;
	const isArriving = kind === "arrive-by";
	const deadline = isArriving ? run - settings.arriveEarly * MINUTE_MS : run;
	const canCatch = ({ departs, legs }: Journey) =>
		departs >= earliest && isKnown(legs, STATIONS);
	const isUsable = (journey: Journey) =>
		canCatch(journey) && isWithin(journey.legs, settings);
	const timetable = { earliest, find, isUsable, to };

	// Only the ones in time can be picked as the safe one.
	const check = (journeys: Journey[]) =>
		Promise.all(
			journeys
				.filter(isUsable)
				.map(toOption)
				.map((option) =>
					isArriving && option.arrives <= run
						? checkChanges(option, timetable)
						: option
				)
		);
	const searchAround = async (): Promise<Results> => {
		const at = Math.max(earliest, run - settings.early * MINUTE_MS);
		const around = await find({ at, from, kind, to });
		return { found: around, isWhole: true, options: await check(around) };
	};
	const { found, isWhole, options } = await (isArriving
		? searchArrivingBy(deadline, from, timetable, check)
		: searchAround());
	const fromUsual = await searchFromUsual(trip, run, options, find);

	const pickSafe = () =>
		(
			suggest(options, kind, deadline, settings) ??
			// Arriving as early as they like isn't possible, but on time is.
			suggest(options, kind, run, settings)
		)?.journey;

	const findUsual = (): Option | undefined => {
		if (usual === undefined) {
			return;
		}
		const minute = minuteOf(momentOf(usual, run));
		const leavesThen = ({ departs }: Journey) => minuteOf(departs) === minute;
		const listed = [...options].sort(byArrival).find(leavesThen);
		if (listed) {
			return listed;
		}
		// The rider's own train may go past their settings, or leave at a time far
		// from the one they set.
		const train = [...found, ...(fromUsual ?? [])]
			.filter(({ legs }) => isKnown(legs, STATIONS))
			.sort(byArrival)
			.find(leavesThen);
		if (!(train || fromUsual)) {
			throw new Error("The usual train couldn't be looked up");
		}
		return train && toOption(train);
	};

	const theirs = findUsual();
	const findSuggested = (): Pick<Plan, "pick" | "suggested"> => {
		if (!isWhole) {
			throw new Error(
				"What leaves after the last in time couldn't be looked up"
			);
		}
		const safe = pickSafe();
		const [first] = [...options].sort(byArrival);
		return { pick: safe ? "safe" : "too-late", suggested: safe ?? first };
	};
	let pick: Plan["pick"] = "usual";
	let suggested: Option | undefined;
	try {
		({ pick, suggested } = findSuggested());
	} catch (error) {
		// They still hear about their own train.
		if (!theirs) {
			throw error;
		}
	}

	const picked = theirs ?? suggested;
	if (!picked) {
		return { pick: "none", ruledOut: found.some(canCatch) };
	}

	const followed = await checkChanges(picked, timetable);
	const near = theirs
		? [...options, ...(fromUsual ?? []).filter(isUsable).map(toOption)]
		: options;
	const outlook = followUsual(followed, near, kind, run, settings);
	return {
		...outlook,
		backupIsUnchecked: fromUsual === null && !outlook.backup,
		pick: theirs ? "usual" : pick,
		suggested,
		trains: listAround(options, suggested ?? followed, followed),
		usualIsMissing: usual !== undefined && !theirs,
	};
};

/** The trains either side of one, with the one they're on always among them. */
const listAround = (
	options: readonly Option[],
	middle: Option,
	followed: Option
): Option[] => {
	const byMinute = new Map<number, Option>();
	for (const option of [followed, middle, ...[...options].sort(byArrival)]) {
		const minute = minuteOf(option.departs);
		if (!byMinute.has(minute)) {
			byMinute.set(minute, option);
		}
	}
	const all = [...byMinute.values()].sort(byDeparture);
	const at = all.findIndex(
		({ departs }) => minuteOf(departs) === minuteOf(middle.departs)
	);
	return all.filter(
		(option, index) =>
			option === followed ||
			(index >= at - LISTED.before && index <= at + LISTED.after)
	);
};
