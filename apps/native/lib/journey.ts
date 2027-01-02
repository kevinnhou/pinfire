/** A way between two stations, as the timetable gives it. */
import type { Leg } from "@pinfire/trips/limits";

import type { Position } from "./stations";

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
	path: readonly Position[];
}

/** All times are in epoch milliseconds. */
export interface Journey {
	arrives: number;
	departs: number;
	legs: readonly (Ride | Walk)[];
}

export const ridesOf = (legs: Journey["legs"]): Ride[] =>
	legs.filter((leg) => leg.mode !== "walk");

/** The first train of the way, which is how the rider knows it. */
export const firstRide = (legs: Journey["legs"]): Ride => ridesOf(legs)[0];
