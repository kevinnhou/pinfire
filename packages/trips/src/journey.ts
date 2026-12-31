import type { Goal } from "./trip";

/** One service, from getting on to getting off. */
export interface Leg {
	arrives: number;
	departs: number;
	/** TfNSW stop ID. */
	from: string;
	/** Line code, such as T1. */
	line: string;
	/** Where the rider boards, such as "Platform 3". */
	platform: string;
	/** TfNSW stop ID. */
	to: string;
	/** Where the service is headed, as its signs say. */
	towards: string;
}

/** One way of making a trip. Times are when it's due, in epoch milliseconds. */
export interface Journey {
	arrives: number;
	departs: number;
	legs: Leg[];
}

type Times = Pick<Journey, "arrives" | "departs">;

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
