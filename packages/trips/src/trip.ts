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

export interface Trip {
	/** The days the goal's time falls on. */
	days: Weekday[];
	/** TfNSW stop ID. */
	from: string;
	goal: Goal;
	/** TfNSW stop ID. */
	to: string;
	/**
	 * When the train they always catch leaves, in minutes after midnight in
	 * Sydney. Without one, they get a suggestion.
	 */
	usual?: number;
}

/** The next moment a trip's goal comes round, if it has any days. */
export const nextRun = (
	{ days, goal }: Pick<Trip, "days" | "goal">,
	now: number
): number | undefined => {
	const clock = toSydney(now);
	const midnight = clock - (clock % DAY_MS);

	// Up to 7, as a weekly trip that has just run is next due this day next week.
	for (let ahead = 0; ahead <= 7; ahead += 1) {
		const run = midnight + ahead * DAY_MS + goal.time * MINUTE_MS;
		const at = fromSydney(run);
		if (at > now && days.includes(new Date(run).getUTCDay() as Weekday)) {
			return at;
		}
	}
};
