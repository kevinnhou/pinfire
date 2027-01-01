/** What a playback shows: the trip a rider makes, and the train they miss. */
import type { Position } from "../stations";

interface Leg {
	arrives: number;
	departs: number;
	/** TfNSW stop ID. */
	from: string;
	/** TfNSW stop ID. */
	to: string;
}

export interface Ride extends Leg {
	line: string;
	mode: "intercity" | "metro" | "train";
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
export interface Morning {
	/** When they want to be there, if they said. */
	arriveBy?: number;
	/** When they set off for the station. */
	leaves: number;
	legs: readonly (Ride | Walk)[];
	/** How many minutes later than they should they set off. */
	minutesLate: number;
	/** The train they were aiming for, when they miss it. */
	missed?: Ride;
	/** When they get to the station. */
	reaches: number;
	/** How they get there, as they chose in Settings. */
	travel: "drive" | "set" | "walk";
}
