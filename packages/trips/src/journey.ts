/**
 * A way between two stations, as PINFIRE's server sends it to the phone. All times
 * are when it's due, in epoch milliseconds.
 */
import type { Leg } from "./limits";

/** One service, from getting on to getting off. */
export interface Ride extends Leg {
	line: string;
	mode: "intercity" | "metro" | "train";
	/** Where the rider boards, such as "Platform 3". */
	platform: string;
	/** Everywhere it stops, from getting on to getting off. */
	stops: readonly { arrives: number; departs: number; station: string }[];
}

/** Between two stations, on the way. */
export interface Walk extends Leg {
	mode: "walk";
	path: readonly { lat: number; lon: number }[];
}

export interface Journey {
	arrives: number;
	departs: number;
	legs: readonly (Ride | Walk)[];
}

export const ridesOf = (legs: Journey["legs"]): Ride[] =>
	legs.filter((leg) => leg.mode !== "walk");

/** The first train of the way, which is how the rider knows it. */
export const firstRide = (legs: Journey["legs"]): Ride => {
	const [first] = ridesOf(legs);
	if (!first) {
		throw new Error("Expected a way to have at least one train");
	}
	return first;
};
