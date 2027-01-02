/** What the app asks a timetable, and how that can go wrong. */
import type { Journey } from "@pinfire/trips/journey";
import type { Goal } from "@pinfire/trips/trip";

export interface Search {
	at: number;
	from: string;
	kind: Goal["kind"];
	to: string;
}

/** Timetables rarely change, so what they say is good for this long. */
export const KEEP_MS = 10 * 60_000;

/** Rejects with a `SearchError`. */
export type Find = (search: Search) => Promise<Journey[]>;

/**
 * Why a search failed:
 * - `network`: the phone couldn't reach PINFIRE's server
 * - `slow`: no answer yet, which can be down to either end
 * - `timetable`: the server answered, but not with any journeys
 */
export type Failure = "network" | "slow" | "timetable";

export class SearchError extends Error {
	readonly failure: Failure;

	constructor(failure: Failure, options?: ErrorOptions) {
		super(`Search failed: ${failure}`, options);
		this.failure = failure;
	}
}

/**
 * For carrying on with `value` when a search fails. Any other error is a mistake
 * in the app, so it isn't hidden.
 */
export const ifSearchFails =
	<T>(value: T) =>
	(error: unknown): T => {
		if (error instanceof SearchError) {
			return value;
		}
		throw error;
	};
