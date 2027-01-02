import type { When } from "@pinfire/trips/trip";
import { describe, expect, it } from "vitest";

import {
	movedTo,
	newDraft,
	stageOf,
	swapped,
	toggleDay,
	toggleRepeat,
	withWhen,
} from "./draft";
import { at, HORNSBY, journey, MARTIN_PLACE, ride } from "./trip/fixtures";

const BY_NINE = { kind: "arrive-by", time: 540 } as const;
const MONDAY: When = { date: "2027-01-04", goal: BY_NINE };
const NINE = at("09:00");

describe("a new trip", () => {
	it("is for the next half hour that's an hour away", () => {
		expect(newDraft(at("08:10")).when).toEqual({
			date: "2027-01-04",
			goal: { kind: "arrive-by", time: 9 * 60 + 30 },
		});
		expect(newDraft(at("23:20")).when).toEqual({
			date: "2027-01-05",
			goal: { kind: "arrive-by", time: 30 },
		});
	});

	it("asks where to first, then where from", () => {
		const draft = newDraft(NINE);
		expect(stageOf(null)).toEqual({ missing: "to", name: "idle" });
		expect(stageOf(draft)).toMatchObject({ missing: "to", name: "picking" });
		expect(stageOf({ ...draft, to: MARTIN_PLACE })).toMatchObject({
			missing: "from",
			name: "picking",
		});
		const ends = { from: HORNSBY, to: MARTIN_PLACE };
		expect(stageOf({ ...draft, ...ends })).toMatchObject({
			name: "planning",
			trip: { ...draft, ...ends },
		});
	});
});

it("takes everything there is to a trip along with its draft", () => {
	const trip = {
		from: HORNSBY,
		// Nothing here knows about this one.
		note: "Window seat",
		to: MARTIN_PLACE,
		train: { departs: 492, rides: [] },
		when: MONDAY,
	};
	const draft = { ...trip, id: "a" };
	expect(stageOf(draft)).toEqual({ draft, name: "planning", trip });
});

it("moves a single day's trip to another day, but keeps a weekly one's days", () => {
	const later = at("10:20") + 86_400_000;
	expect(movedTo(MONDAY, later)).toEqual({
		date: "2027-01-05",
		goal: { kind: "arrive-by", time: 620 },
	});
	expect(movedTo({ days: [1, 3], goal: BY_NINE }, later)).toEqual({
		days: [1, 3],
		goal: { kind: "arrive-by", time: 620 },
	});
});

it("moves a weekly trip's days when its train crosses midnight", () => {
	const late = at("23:15");
	const night = { kind: "arrive-by", time: 15 } as const;
	const train = journey(ride("23:40", "23:59"));
	const around = swapped(
		{ days: [2, 0], goal: night },
		late + 3_600_000,
		train
	);
	expect(around).toEqual({
		days: [1, 6],
		goal: { kind: "depart-around", time: 23 * 60 + 40 },
	});
	const overnight = { arrives: late + 2_700_000, departs: late, legs: [] };
	const goal = { kind: "depart-around", time: 23 * 60 + 15 } as const;
	expect(swapped({ days: [5, 6], goal }, late, overnight)).toEqual({
		days: [6, 0],
		goal: { kind: "arrive-by", time: 0 },
	});
});

it("keeps to the same train when the kind of time changes", () => {
	const train = journey(ride("08:12", "08:51"));
	const around = swapped(MONDAY, NINE, train);
	expect(around.goal).toEqual({ kind: "depart-around", time: 8 * 60 + 10 });
	expect(swapped(around, at("08:10"), train).goal).toEqual(BY_NINE);
	expect(swapped(MONDAY, NINE).goal).toEqual({
		kind: "depart-around",
		time: 540,
	});
});

it("only lets go of the train they picked for another time", () => {
	const train = { departs: 492, rides: [] };
	const trip = { train, when: MONDAY };
	const weekly = toggleRepeat(MONDAY, NINE);
	expect(withWhen(trip, weekly)).toEqual({ train, when: weekly });
	const nextDay = movedTo(MONDAY, NINE + 86_400_000);
	expect(withWhen(trip, nextDay).train).toBe(train);
	const around = swapped(MONDAY, NINE, journey(ride("08:12", "08:51")));
	expect(withWhen(trip, around).train).toBe(train);
	const later = movedTo(MONDAY, at("10:00"));
	expect(withWhen(trip, later)).toEqual({ train: undefined, when: later });
});

describe("repeating", () => {
	it("starts with weekdays, or the one day at the weekend", () => {
		expect(toggleRepeat(MONDAY, NINE)).toEqual({
			days: [1, 2, 3, 4, 5],
			goal: BY_NINE,
		});
		const sunday = { date: "2027-01-03", goal: BY_NINE };
		expect(toggleRepeat(sunday, NINE - 86_400_000)).toEqual({
			days: [0],
			goal: BY_NINE,
		});
	});

	it("goes back to the next day it runs", () => {
		const weekly = { days: [1, 2] as (1 | 2)[], goal: BY_NINE };
		expect(toggleRepeat(weekly, NINE)).toEqual(MONDAY);
		expect(toggleDay(weekly, 2, NINE)).toEqual({ days: [1], goal: BY_NINE });
		expect(toggleDay(weekly, 6, NINE)).toEqual({
			days: [1, 2, 6],
			goal: BY_NINE,
		});
		// Without a day left, it's for one day again.
		expect(toggleDay({ days: [1], goal: BY_NINE }, 1, NINE)).toEqual(MONDAY);
	});
});
