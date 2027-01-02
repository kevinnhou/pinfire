import type { Leg, Limits } from "./limits";
import { brokenLimits, tightChanges } from "./limits";
import { MINUTE_MS, minuteOf } from "./sydney-time";
import type { Goal } from "./trip";

/** When a journey is due to leave and arrive. */
interface Times {
	arrives: number;
	/**
	 * When the rider arrives if they miss a change too tight to count on.
	 * Infinity if nothing gets them there. Null if no change is that tight, or
	 * if it hasn't been looked up.
	 */
	arrivesIfChangeMissed: number | null;
	departs: number;
	legs: readonly Leg[];
}

/** Whether nobody has looked up what missing one of its tight changes means. */
const isUnchecked = ({ arrivesIfChangeMissed, legs }: Times) =>
	arrivesIfChangeMissed === null && tightChanges(legs).length > 0;

/** What the rider can change about how a train is picked, all in minutes. */
export const PREFERENCES = {
	/** How much earlier to leave so there's another train in time behind it. */
	backup: { choices: [0, 10, 20, 30, 45], standard: 30 },
	/** How long before the time set a train may leave, departing around it. */
	early: { choices: [0, 5, 10, 15], standard: 5 },
	/** How long to have at the station when missing the train costs a lot. */
	extra: { choices: [0, 5, 10, 15], standard: 10 },
	/** How late the rider may end up if something is missed. */
	late: { choices: [0, 5, 10, 15, 20, 30], standard: 0 },
} as const;

export type Preferences = Record<keyof typeof PREFERENCES, number>;

interface Options extends Partial<Preferences> {
	/** How long before any train the rider likes to be at the station. */
	earliness?: number;
}

/**
 * Why a journey was picked:
 * - `accepted-risk`: later than the safe one, and the rider is fine with that
 * - `closest`: leaves closest to the time set
 * - `has-backup`: another in time leaves after it
 * - `last-in-time`: nothing safer leaves soon enough before it
 * - `only-one`: nothing else arrives in time
 */
export type Reason =
	"accepted-risk" | "closest" | "has-backup" | "last-in-time" | "only-one";

/** What the rider needs to know about a journey, however it was picked. */
interface Outlook<T> {
	/** Whether `spare` is more than they like, as missing it costs a lot. */
	allowsExtra: boolean;
	/** What the rider would take if they miss it. */
	backup?: T;
	journey: T;
	/** How late they'd be if they miss it, in minutes. Infinity with no backup. */
	lateIfMissed: number;
	/** How long before it leaves to be at the station, in minutes. */
	spare: number;
}

export interface Suggestion<T> extends Outlook<T> {
	/** The last they could take instead, with more risk. */
	later?: T;
	reason: Reason;
	/** What would be picked if the rider accepted no risk. */
	safe: T;
}

/**
 * What has to be looked up with `arrivalIfChangeMissed` first, as it could
 * change which journey is suggested. There may be more to ask about after that.
 */
export interface Unchecked<T> {
	unchecked: T[];
}

/** What the rider needs to know about the train they're on. */
export interface Followed<T> extends Outlook<T> {
	/** The rider's settings it goes past, to warn them about. */
	breaks: (keyof Limits | "early")[];
	/** How late it gets in. */
	minutesLate: number;
}

/** How many minutes before a train to be at the station, unless they say. */
export const STANDARD_EARLINESS = 2;
/** A slower train is left out if one this soon after it arrives first. */
const OVERTAKEN_WITHIN_MINUTES = 10;
/** Missing a train that costs more than this is worth extra time to avoid. */
const COSTLY_MINUTES = 20;

/**
 * The minute a journey leaves, as the rider sees it. Timetables carry seconds,
 * so a 7:10:12 and a 7:40:18 would otherwise be more than 30 minutes apart.
 */
const leaving = ({ departs }: Times) => minuteOf(departs);

/**
 * Only the explanation needs a count. Compare the original legs on an exact
 * time match so different lines or connections still count separately.
 */
const sameJourney = (a: Times, b: Times) =>
	a === b ||
	(a.departs === b.departs &&
		a.arrives === b.arrives &&
		a.arrivesIfChangeMissed === b.arrivesIfChangeMissed &&
		JSON.stringify(a.legs) === JSON.stringify(b.legs));

/**
 * For choosing a train: minutes past the target, where any part of a minute
 * counts as a whole one.
 */
const lateBy = (arrives: number, target: number) =>
	Math.max(0, Math.ceil((arrives - target) / MINUTE_MS));

/**
 * For telling the rider: minutes past the target on a clock. An 8:41:36 would
 * otherwise be late for 8:41 every day.
 */
const clockLateBy = (arrives: number, target: number) =>
	Math.max(0, minuteOf(arrives) - minuteOf(target));

/** Leaves the latest; of those, arrives first. */
const latest = (a: Times, b: Times) =>
	leaving(b) - leaving(a) || a.arrives - b.arrives;

/** Arrives first; of those, leaves the latest. */
const soonest = (a: Times, b: Times) =>
	a.arrives - b.arrives || leaving(b) - leaving(a);

/** The one that scores the least. The first wins a tie. Scores even a lone one. */
const least = <T>(options: readonly T[], score: (option: T) => number) =>
	options
		.map((option) => ({ option, score: score(option) }))
		.reduce((best, scored) => (scored.score < best.score ? scored : best))
		.option;

const isOvertaken = (journey: Times, all: readonly Times[]) =>
	all.some((other) => {
		const gap = leaving(other) - leaving(journey);
		return (
			gap > 0 &&
			gap <= OVERTAKEN_WITHIN_MINUTES &&
			other.arrives < journey.arrives
		);
	});

/** The first train of a journey, and how long the rider walks to get to it. */
const firstTrain = ({ departs, legs }: Times) => {
	const ride = legs.find(({ mode }) => mode !== "walk");
	if (!ride) {
		return { departs, walk: 0 };
	}
	const walk = legs
		.slice(0, legs.indexOf(ride))
		.reduce((total, leg) => total + leg.arrives - leg.departs, 0);
	return { departs: ride.departs, from: ride.from, walk };
};

/**
 * Whether the rider can still take a journey once they've missed another. They
 * find out as its first train goes. By then they may have walked to it, and have
 * to walk back for one that starts anywhere else.
 */
export const isStillAhead = (other: Times, missed: Times): boolean => {
	const gone = firstTrain(missed);
	const next = firstTrain(other);
	return next.from === gone.from
		? minuteOf(next.departs) > minuteOf(gone.departs)
		: minuteOf(other.departs) > minuteOf(gone.departs + gone.walk);
};

/** The first to arrive of those still ahead, given all sorted by arrival. */
const backupFor = <T extends Times>(journey: T, byArrival: readonly T[]) =>
	byArrival.find((other) => isStillAhead(other, journey));

const arrivalOf = (backup: Times | undefined) =>
	backup?.arrives ?? Number.POSITIVE_INFINITY;

const outlookOf = <T extends Times>(
	journey: T,
	byArrival: readonly T[],
	target: number,
	{
		earliness = STANDARD_EARLINESS,
		extra = PREFERENCES.extra.standard,
		late = PREFERENCES.late.standard,
	}: Options
): Outlook<T> => {
	const backup = backupFor(journey, byArrival);
	const lateIfMissed = clockLateBy(arrivalOf(backup), target);
	// A cost the rider has accepted isn't worth guarding against.
	const isCostly = lateIfMissed > Math.max(COSTLY_MINUTES, late);
	return {
		allowsExtra: isCostly && extra > earliness,
		backup,
		journey,
		lateIfMissed,
		spare: isCostly ? Math.max(earliness, extra) : earliness,
	};
};

/**
 * The best journey for a goal at a given moment, and what the rider needs to
 * know about it. Nothing if no journey meets the goal. For a train the rider
 * picked, use `follow`.
 *
 * Arriving by a time, a journey must arrive by then. Departing around a time,
 * it must leave no more than `early` minutes before it. One that's soon
 * overtaken never counts.
 *
 * The safe journey for departing around is the closest to the time set. For
 * arriving by, it's the one that costs the least if something is missed, then
 * the last to leave, among those within `backup` minutes of the last in time.
 * The rider only gets a later one if being late by up to `late` minutes is
 * fine with them.
 *
 * Asks for a check when a tight change affects the choice and hasn't had one: on
 * those that could be the safe one when arriving by, and on later ones when
 * `late` is above 0.
 *
 * Pass every journey found, not only those that meet the goal: without the ones
 * that leave after them, a journey looks like it has no backup.
 */
export const suggest = <T extends Times>(
	journeys: readonly T[],
	kind: Goal["kind"],
	at: number,
	options: Options = {}
): Suggestion<T> | Unchecked<T> | undefined => {
	const {
		backup: windowMinutes = PREFERENCES.backup.standard,
		early = PREFERENCES.early.standard,
		late = PREFERENCES.late.standard,
	} = options;
	const arriveBy = kind === "arrive-by";
	const allowed = journeys
		.filter(
			(option) =>
				(arriveBy
					? option.arrives <= at
					: leaving(option) >= at / MINUTE_MS - early) &&
				!isOvertaken(option, journeys)
		)
		.sort(latest);
	const [last] = allowed;
	if (!last) {
		return;
	}

	// A backup can arrive too late to be a suggestion. Rank all arrivals
	// once, then take the first that leaves after each candidate.
	const byArrival = [...journeys].sort(soonest);
	const costAtWorst = (option: T, deadline: number) =>
		Math.max(
			lateBy(arrivalOf(backupFor(option, byArrival)), deadline),
			lateBy(option.arrivesIfChangeMissed ?? deadline, deadline)
		);

	const inWindow = allowed.filter(
		(option) => leaving(last) - leaving(option) <= windowMinutes
	);
	if (arriveBy && inWindow.some(isUnchecked)) {
		return { unchecked: inWindow.filter(isUnchecked) };
	}
	const safe = arriveBy
		? least(inWindow, (option) => costAtWorst(option, at))
		: least(allowed, (option) => Math.abs(leaving(option) - at / MINUTE_MS));
	const target = arriveBy ? at : safe.arrives;
	const riskier = allowed.filter(
		(option) => leaving(option) > leaving(safe) && option.arrives <= target
	);
	// The latest they'd be fine with, or one that might turn out to be.
	const accepted =
		late > 0
			? riskier.find((option) => costAtWorst(option, target) <= late)
			: undefined;
	if (accepted && isUnchecked(accepted)) {
		return { unchecked: [accepted] };
	}
	const journey = accepted ?? safe;

	let reason: Reason = "has-backup";
	if (accepted) {
		reason = "accepted-risk";
	} else if (!arriveBy) {
		reason = "closest";
	} else if (allowed.every((option) => sameJourney(option, journey))) {
		reason = "only-one";
	} else if (leaving(journey) === leaving(last)) {
		reason = "last-in-time";
	}

	return {
		...outlookOf(journey, byArrival, target, options),
		later: riskier.find((option) => leaving(option) > leaving(journey)),
		reason,
		safe,
	};
};

/**
 * What the rider needs to know about a train, such as the one they usually catch.
 * Their own is followed even if it gets in late or goes past their settings. When
 * it's late, `suggest` finds what to offer instead.
 *
 * It needn't be among `journeys`, which are the ones within their limits.
 */
export const follow = <T extends Times>(
	train: T,
	journeys: readonly T[],
	kind: Goal["kind"],
	at: number,
	settings: Limits & Options
): Followed<T> => {
	const { early = PREFERENCES.early.standard } = settings;
	const target = kind === "arrive-by" ? at : train.arrives;
	const breaks: Followed<T>["breaks"] = brokenLimits(train.legs, settings);
	if (kind === "depart-around" && leaving(train) < at / MINUTE_MS - early) {
		breaks.push("early");
	}
	return {
		...outlookOf(train, [...journeys].sort(soonest), target, settings),
		breaks,
		minutesLate: clockLateBy(train.arrives, target),
	};
};
