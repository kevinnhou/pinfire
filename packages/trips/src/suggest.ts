import type { Goal } from "./trip";

/** When a journey is due to leave and arrive. */
interface Times {
	arrives: number;
	departs: number;
}

/** Leaves the latest; of those, arrives first. */
const latest = (a: Times, b: Times) =>
	b.departs - a.departs || a.arrives - b.arrives;

/** Arrives first; of those, leaves the latest. */
const soonest = (a: Times, b: Times) =>
	a.arrives - b.arrives || b.departs - a.departs;

/**
 * The journey that best meets a goal at a given moment. Arriving by a time,
 * it's the last to leave that still makes it. Departing around a time, it's the
 * first to arrive of those that leave from then on.
 */
export const suggest = <T extends Times>(
	journeys: readonly T[],
	kind: Goal["kind"],
	at: number
): T | undefined => {
	if (kind === "arrive-by") {
		return journeys.filter(({ arrives }) => arrives <= at).sort(latest)[0];
	}
	return journeys.filter(({ departs }) => departs >= at).sort(soonest)[0];
};
