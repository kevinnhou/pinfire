/** A trip the rider is putting together. */
import { MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";
import type { Goal, Trip, Weekday, When } from "@pinfire/trips/trip";

import { minuteOfDay } from "./clock";
import type { Journey } from "./journey";
import type { SavedTrip } from "./trips";

export interface Draft {
	/** TfNSW stop IDs, like `to`. Left out until they're picked. */
	from?: string;
	/** The trip being changed, if it isn't a new one. */
	id?: string;
	to?: string;
	/** The train they picked, in minutes after midnight. Without one, it's the suggested one. */
	usual?: number;
	when: When;
}

const HOUR_MS = 60 * MINUTE_MS;
const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5];

const dateOf = (at: number) =>
	new Date(toSydney(at)).toISOString().slice(0, 10);
const weekdayOf = (date: string) => new Date(date).getUTCDay() as Weekday;

const roundUp = (at: number, ms: number) => Math.ceil(at / ms) * ms;

/** The same goal at another moment. A trip that repeats keeps its days. */
export const movedTo = (
	when: When,
	at: number,
	kind: Goal["kind"] = when.goal.kind
): When => {
	const goal = { kind, time: minuteOfDay(at) };
	return "days" in when
		? { days: when.days, goal }
		: { date: dateOf(at), goal };
};

/** Somewhere they're going soon, with time for the train to get there. */
export const newDraft = (now: number): Draft => {
	const soon = roundUp(now + HOUR_MS, HOUR_MS / 2);
	return {
		when: {
			date: dateOf(soon),
			goal: { kind: "arrive-by", time: minuteOfDay(soon) },
		},
	};
};

export const draftOf = ({
	from,
	id,
	to,
	usual,
	...when
}: SavedTrip): Draft => ({
	from,
	id,
	to,
	usual,
	when,
});

/** The station to pick next, if there's one missing. */
export const missingStation = (draft: Draft | null): "from" | "to" | null => {
	if (!draft?.to) {
		return "to";
	}
	return draft.from ? null : "from";
};

/** The trip a draft comes to, once it has both its stations. */
export const tripOf = (draft: Draft | null): Trip | undefined => {
	if (!(draft?.from && draft.to)) {
		return;
	}
	const { from, to, usual, when } = draft;
	return { ...when, from, to, usual };
};

/** People say "around ten past", but "by quarter past". */
const ROUNDING = { around: 5 * MINUTE_MS, by: 15 * MINUTE_MS };

/** The other kind of goal that fits the same train. */
export const swapped = (when: When, run: number, journey?: Journey): When => {
	const { arrives, departs } = journey ?? { arrives: run, departs: run };
	return when.goal.kind === "arrive-by"
		? movedTo(
				when,
				Math.round(departs / ROUNDING.around) * ROUNDING.around,
				"depart-around"
			)
		: movedTo(when, roundUp(arrives, ROUNDING.by), "arrive-by");
};

/** From one day to every week, or back to the next day it runs. */
export const toggleRepeat = (when: When, run: number): When => {
	const { goal } = when;
	if ("days" in when) {
		return { date: dateOf(run), goal };
	}
	const day = weekdayOf(when.date);
	return { days: WEEKDAYS.includes(day) ? WEEKDAYS : [day], goal };
};

/** Adds or takes away a day. Without any left, it no longer repeats. */
export const toggleDay = (
	{ days, goal }: Extract<When, { days: Weekday[] }>,
	day: Weekday,
	run: number
): When => {
	if (!days.includes(day)) {
		return { days: [...days, day], goal };
	}
	const rest = days.filter((other) => other !== day);
	return rest.length > 0 ? { days: rest, goal } : { date: dateOf(run), goal };
};
