import type { When } from "@pinfire/trips/trip";
import { describe, expect, it } from "vitest";

import {
	draftOf,
	missingStation,
	movedTo,
	newDraft,
	swapped,
	toggleDay,
	toggleRepeat,
	tripOf,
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
		expect(missingStation(null)).toBe("to");
		expect(missingStation(draft)).toBe("to");
		expect(missingStation({ ...draft, to: MARTIN_PLACE })).toBe("from");
		expect(tripOf({ ...draft, to: MARTIN_PLACE })).toBeUndefined();
		const whole = { ...draft, from: HORNSBY, to: MARTIN_PLACE };
		expect(missingStation(whole)).toBeNull();
		expect(tripOf(whole)).toMatchObject({
			...draft.when,
			from: HORNSBY,
			to: MARTIN_PLACE,
		});
	});
});

it("changes a saved trip without losing any of it", () => {
	const saved = {
		...MONDAY,
		from: HORNSBY,
		id: "a",
		to: MARTIN_PLACE,
		usual: 492,
	};
	const draft = draftOf(saved);
	expect({ ...tripOf(draft), id: draft.id }).toEqual(saved);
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
