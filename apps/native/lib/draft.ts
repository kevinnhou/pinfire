/** A trip the rider is putting together. */

import type { Journey } from "@pinfire/trips/journey";
import { MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";
import type { Goal, Trip, Weekday, When } from "@pinfire/trips/trip";
import { dayOf, minuteOfDay } from "./clock";

/** A trip whose stations may still be missing. */
export interface Draft extends Omit<Trip, "from" | "to"> {
	from?: string;
	/** The trip being changed, if it isn't a new one. */
	id?: string;
	to?: string;
}

/** Where the rider is up to with a trip. */
export type Stage =
	| { missing: "to"; name: "idle" }
	| { draft: Draft; missing: "from" | "to"; name: "picking" }
	| { draft: Draft; name: "planning"; trip: Trip };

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

/** Where to comes first, then where from. With both, there's a trip to plan. */
export const stageOf = (draft: Draft | null): Stage => {
	if (!draft) {
		return { missing: "to", name: "idle" };
	}
	const { from, id, to, ...rest } = draft;
	if (!to) {
		return { draft, missing: "to", name: "picking" };
	}
	return from
		? { draft, name: "planning", trip: { ...rest, from, to } }
		: { draft, missing: "from", name: "picking" };
};

/** People say "around ten past", but "by quarter past". */
const ROUNDING = { around: 5 * MINUTE_MS, by: 15 * MINUTE_MS };

const WEEK_DAYS = 7;

/** The other kind of goal that fits the same train. */
export const swapped = (when: When, run: number, journey?: Journey): When => {
	const { arrives, departs } = journey ?? { arrives: run, departs: run };
	const [at, kind] =
		when.goal.kind === "arrive-by"
			? ([
					Math.round(departs / ROUNDING.around) * ROUNDING.around,
					"depart-around",
				] as const)
			: ([roundUp(arrives, ROUNDING.by), "arrive-by"] as const);
	const moved = movedTo(when, at, kind);
	if ("date" in moved) {
		return moved;
	}
	// A train can leave before midnight and get there after it.
	const later = dayOf(at) - dayOf(run) + WEEK_DAYS;
	return {
		...moved,
		days: moved.days.map((day) => ((day + later) % WEEK_DAYS) as Weekday),
	};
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

/**
 * What changes when the rider sets another time or other days. One the app picked
 * was only for the trip as it was. Another time is a new question, so it lets go
 * of one they picked too. Other days don't, and neither does the other kind of
 * goal, which is worked out from that train.
 */
export const withWhen = (
	{ train, when: { goal } }: Pick<Trip, "train" | "when">,
	when: When
): Pick<Trip, "train" | "when"> => {
	const isMoved = when.goal.kind === goal.kind && when.goal.time !== goal.time;
	return { train: isMoved || train?.isSuggested ? undefined : train, when };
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
