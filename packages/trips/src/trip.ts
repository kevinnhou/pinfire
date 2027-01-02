import { fromSydney, MINUTE_MS, toSydney } from "./sydney-time";

const DAY_MS = 24 * 60 * MINUTE_MS;

/** Sunday is 0, as in `Date`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** What the rider wants from a trip, whichever service ends up meeting it. */
export interface Goal {
	kind: "arrive-by" | "depart-around";
	/** Minutes after midnight in Sydney. */
	time: number;
}

/** On a single day. */
export interface Once {
	/** The day the goal's time falls on in Sydney, such as 2027-01-04. */
	date: string;
	goal: Goal;
}

/** Every week. */
export interface Weekly {
	/** The days the goal's time falls on. */
	days: Weekday[];
	goal: Goal;
}

/** When a trip is for. */
export type When = Once | Weekly;

/** A train to stay on, as the rider would know it again on another day. */
export interface Train {
	/** Minutes after midnight in Sydney. */
	departs: number;
	/** The app picked it, for the day it was added for. Any other day starts again. */
	isSuggested?: boolean;
	/**
	 * The services on the way and where they get on each, in order. Another train
	 * can leave at the same time and go a different way. Empty if it isn't known.
	 */
	rides: { from: string; line: string }[];
}

export interface Trip {
	/** TfNSW stop ID. */
	from: string;
	/** TfNSW stop ID. */
	to: string;
	/**
	 * The one they catch: every time for a weekly trip, or on the day for a single
	 * one. Without it, they get a suggestion.
	 */
	train?: Train;
	when: When;
}

/** The next moment a trip's goal comes round, unless that was the last. */
export const nextRun = (when: When, now: number): number | undefined => {
	const time = when.goal.time * MINUTE_MS;
	if ("date" in when) {
		const at = fromSydney(Date.parse(when.date) + time);
		return at > now ? at : undefined;
	}
	const clock = toSydney(now);
	const midnight = clock - (clock % DAY_MS);

	// Up to 7, as a weekly trip that has just run is next due this day next week.
	for (let ahead = 0; ahead <= 7; ahead += 1) {
		const run = midnight + ahead * DAY_MS + time;
		const at = fromSydney(run);
		if (at > now && when.days.includes(new Date(run).getUTCDay() as Weekday)) {
			return at;
		}
	}
};
