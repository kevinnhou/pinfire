import type { Goal } from "./trip";

/** When a journey is due to leave and arrive. */
interface Times {
	arrives: number;
	departs: number;
}

/** What missing the suggested train may cost the rider. */
export type Risk = "safe" | "balanced" | "last-minute";

/** The rider's settings. */
export interface Preferences {
	/** How early a train may leave and still count as "around" the time set. */
	earlyMinutes?: number;
	risk?: Risk;
}

const MINUTE_MS = 60_000;

export const DEFAULT_EARLY_MINUTES = 5;
export const DEFAULT_RISK: Risk = "balanced";

/** The most minutes past the target that missing the train may cost. */
const MISS_LIMIT_MINUTES: Record<Risk, number> = {
	balanced: 10,
	"last-minute": Number.POSITIVE_INFINITY,
	safe: 0,
};

/** Leaves the latest; of those, arrives first. */
const latest = (a: Times, b: Times) =>
	b.departs - a.departs || a.arrives - b.arrives;

/** Arrives first; of those, leaves the latest. */
const soonest = (a: Times, b: Times) =>
	a.arrives - b.arrives || b.departs - a.departs;

/** Orders numbers that may be infinite, where `Infinity - Infinity` is NaN. */
const compare = (a: number, b: number) => (a === b ? 0 : a - b);

/**
 * How far past the target the rider arrives if they miss this journey: the
 * later of its own arrival and its backup's, never below 0. The backup is the
 * earliest arrival among the journeys that leave after it. With none, it's
 * infinite. The journey's own arrival counts so that a slow train isn't safe
 * just because an express follows it.
 */
const missCost = (journey: Times, all: readonly Times[], target: number) => {
	const backups = all.filter(({ departs }) => departs > journey.departs);
	const backup = Math.min(...backups.map(({ arrives }) => arrives));
	return Math.max(0, Math.max(journey.arrives, backup) - target);
};

/**
 * The journey that best meets a goal at a given moment.
 *
 * Arriving by a time, a journey must arrive by then. Departing around a time,
 * it must leave no more than `earlyMinutes` before it. Of those, the rider's
 * `risk` caps how far past the target they'd arrive if they missed the train.
 * The target is the time set, or for departing around, the earliest arrival
 * among the allowed journeys. Within the cap, arriving by takes the last to
 * leave and departing around takes the first to arrive. If none is within the
 * cap, the lowest cost wins, then the same order.
 *
 * Pass every journey found, not only those that fit: a backup may leave after
 * them. With none leaving after it, a journey looks like it has no backup, and
 * only `last-minute` accepts that.
 */
export const suggest = <T extends Times>(
	journeys: readonly T[],
	kind: Goal["kind"],
	at: number,
	{
		earlyMinutes = DEFAULT_EARLY_MINUTES,
		risk = DEFAULT_RISK,
	}: Preferences = {}
): T | undefined => {
	const arriveBy = kind === "arrive-by";
	const earliestDeparture = at - earlyMinutes * MINUTE_MS;
	const allowed = journeys.filter(({ arrives, departs }) =>
		arriveBy ? arrives <= at : departs >= earliestDeparture
	);
	const target = arriveBy
		? at
		: Math.min(...allowed.map(({ arrives }) => arrives));
	const order = arriveBy ? latest : soonest;
	const limit = MISS_LIMIT_MINUTES[risk] * MINUTE_MS;

	// Costs within the limit tie, so the order decides between them.
	const ranked = allowed.map((journey) => ({
		journey,
		rank: Math.max(limit, missCost(journey, journeys, target)),
	}));
	ranked.sort((a, b) => compare(a.rank, b.rank) || order(a.journey, b.journey));
	return ranked[0]?.journey;
};
