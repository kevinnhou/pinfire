import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { Weekday, When } from "@pinfire/trips/trip";
import { describe, expect, it } from "vitest";

import { at, CHATSWOOD, HORNSBY, MARTIN_PLACE } from "./trip/fixtures";
import type { PickedTrip, Saved, SavedTrip } from "./trips";
import {
	currentRun,
	inOrder,
	popularStops,
	readTrips,
	shownTrip,
	toSave,
} from "./trips";

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5];
const TO_WORK: SavedTrip = {
	from: HORNSBY,
	id: "a",
	since: at("07:00"),
	to: MARTIN_PLACE,
	train: {
		departs: 492,
		rides: [
			{ from: HORNSBY, line: "T1" },
			{ from: CHATSWOOD, line: "M1" },
		],
	},
	when: { days: WEEKDAYS, goal: { kind: "arrive-by", time: 540 } },
};
const HOME: SavedTrip = {
	from: MARTIN_PLACE,
	id: "b",
	since: at("07:00"),
	to: HORNSBY,
	when: { days: WEEKDAYS, goal: { kind: "depart-around", time: 1050 } },
};
const ONCE: SavedTrip = {
	from: HORNSBY,
	id: "c",
	since: at("07:00"),
	to: CHATSWOOD,
	train: { departs: 620, isSuggested: true, rides: [] },
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 11 * 60 } },
};
const NOTHING: Saved = { arrivals: {}, stops: [], trips: [], unread: [] };
const DAY_MS = 86_400_000;

/** After closing the app and opening it again. */
const reopened = (saved: Saved) => readTrips(JSON.stringify(toSave(saved)));

it("reads back what was saved", () => {
	const saved = {
		arrivals: { a: { arrives: at("09:10"), run: at("09:00") } },
		stops: [HORNSBY],
		trips: [TO_WORK, HOME, ONCE],
		unread: [],
	};
	expect(reopened(saved)).toEqual(saved);
});

it("reads trips from before the time had a place of its own", () => {
	const { days, goal } = { days: WEEKDAYS, goal: TO_WORK.when.goal };
	const weekly = { days, from: HORNSBY, goal, id: "a", to: MARTIN_PLACE };
	const once = { ...weekly, date: "2027-01-04", days: undefined, id: "c" };
	const trips = [{ ...weekly, usual: 492 }, once];
	const now = { from: HORNSBY, since: 0, to: MARTIN_PLACE };
	expect(readTrips(JSON.stringify({ trips }))).toEqual({
		...NOTHING,
		trips: [
			{
				...now,
				id: "a",
				train: { departs: 492, rides: [] },
				when: { days, goal },
			},
			{ ...now, id: "c", when: { date: "2027-01-04", goal } },
		],
	});
});

it("keeps what it can't read, without letting it near the good trips", () => {
	const damaged = [
		{ ...TO_WORK, when: { ...TO_WORK.when, days: [] } },
		{ ...TO_WORK, from: "nowhere" },
		{ ...ONCE, when: { ...ONCE.when, date: "4 January" } },
		{
			...HOME,
			when: { ...HOME.when, goal: { kind: "arrive-by", time: 1440 } },
		},
		null,
	];
	const file = { stops: ["nowhere", HORNSBY], trips: [...damaged, HOME] };
	const saved = readTrips(JSON.stringify(file));
	expect(saved).toMatchObject({ stops: [HORNSBY], trips: [HOME] });
	expect(reopened({ ...saved, trips: [] }).unread).toEqual(damaged);
	for (const nothing of [null, "", "{", "[]", '{"trips":1}']) {
		expect(readTrips(nothing)).toEqual(NOTHING);
	}
});

it("keeps a trip but not a damaged train", () => {
	const trips = [{ ...TO_WORK, train: { departs: "8:12" } }];
	expect(readTrips(JSON.stringify({ trips })).trips).toEqual([
		{ ...TO_WORK, train: undefined },
	]);
});

describe("when a trip is over", () => {
	it("is at its time, until it's known when its train gets there", () => {
		const { when } = TO_WORK;
		expect(currentRun(when, at("08:59"))).toBe(at("09:00"));
		expect(currentRun(when, at("09:00"))).toBe(at("09:00") + DAY_MS);
	});

	it("is when its train gets there, if that's later", () => {
		const late = { arrives: at("09:10"), run: at("09:00") };
		const { when } = TO_WORK;
		expect(currentRun(when, at("09:09"), late)).toBe(at("09:00"));
		expect(currentRun(when, at("09:10"), late)).toBe(at("09:00") + DAY_MS);
		const early = { arrives: at("08:40"), run: at("09:00") };
		expect(currentRun(when, at("08:59"), early)).toBe(at("09:00"));
	});

	it("goes by the last one until the app has looked this one up", () => {
		const late = { arrives: at("09:10") - DAY_MS, run: at("09:00") - DAY_MS };
		const { when } = TO_WORK;
		expect(currentRun(when, at("09:09"), late)).toBe(at("09:00"));
		expect(currentRun(when, at("09:10"), late)).toBe(at("09:00") + DAY_MS);
	});

	it("never comes back once the next one is looked up", () => {
		for (const minutes of [-20, 0, 10, 25, 50]) {
			for (const { when } of [TO_WORK, HOME]) {
				const arrivalFor = (run: number) => ({
					arrives: run + minutes * MINUTE_MS,
					run,
				});
				const first = currentRun(when, at("07:00")) ?? 0;
				const over = first + Math.max(0, minutes) * MINUTE_MS;
				const next = currentRun(when, over, arrivalFor(first)) ?? 0;
				expect(next).toBe(first + DAY_MS);
				// Even if the next one's train is a slower one.
				const slower = { arrives: next + 3 * 60 * MINUTE_MS, run: next };
				expect(currentRun(when, over, arrivalFor(next))).toBe(next);
				expect(currentRun(when, over, slower)).toBe(next);
			}
		}
	});

	it("allows for a train that leaves after the time set", () => {
		const { when } = HOME;
		expect(currentRun(when, at("17:45"))).toBe(at("17:30"));
		expect(currentRun(when, at("18:00"))).toBe(at("17:30") + DAY_MS);
		const arrival = { arrives: at("18:14"), run: at("17:30") };
		expect(currentRun(when, at("18:13"), arrival)).toBe(at("17:30"));
	});

	it("still counts after midnight", () => {
		const when: When = { days: [1], goal: { kind: "arrive-by", time: 1430 } };
		const arrival = { arrives: at("00:20") + DAY_MS, run: at("23:50") };
		const next = at("23:50") + 7 * DAY_MS;
		expect(currentRun(when, at("00:10") + DAY_MS, arrival)).toBe(at("23:50"));
		expect(currentRun(when, at("00:20") + DAY_MS, arrival)).toBe(next);
	});

	it("is for good, on a single day", () => {
		expect(currentRun(ONCE.when, at("10:59"))).toBe(at("11:00"));
		expect(currentRun(ONCE.when, at("11:00"))).toBeUndefined();
		const trips = [TO_WORK, HOME, ONCE];
		const shown = (time: string, arrivals = {}) =>
			inOrder({ arrivals, trips }, at(time)).map(({ trip }) => trip);
		expect(shown("10:00")).toEqual([ONCE, HOME, TO_WORK]);
		expect(shown("11:05")).toEqual([HOME, TO_WORK]);
		const late = { c: { arrives: at("11:08"), run: at("11:00") } };
		expect(shown("11:05", late)).toEqual([ONCE, HOME, TO_WORK]);
	});
});

const shownAt = (time: string, picked: PickedTrip | null = null) =>
	shownTrip(inOrder({ arrivals: {}, trips: [TO_WORK, HOME] }, at(time)), picked)
		?.trip;

it("shows the trip that comes up first", () => {
	expect(shownAt("07:00")).toBe(TO_WORK);
	expect(shownAt("10:00")).toBe(HOME);
	expect(shownAt("20:00")).toBe(TO_WORK);
	expect(shownTrip([], null)).toBeUndefined();
});

it("keeps to the trip they switched to until the one due has passed", () => {
	const home = { id: HOME.id, insteadOf: at("09:00") };
	expect(shownAt("07:00", home)).toBe(HOME);
	expect(shownAt("09:00", home)).toBe(HOME);
	expect(shownAt("20:00", home)).toBe(TO_WORK);
	// Yesterday's pick says nothing about today.
	const work = { id: TO_WORK.id, insteadOf: at("17:30") - DAY_MS };
	expect(shownAt("10:00", work)).toBe(HOME);
});

it("goes back to the first trip when the one they switched to is deleted", () => {
	const gone = { id: "gone", insteadOf: at("09:00") };
	expect(shownAt("07:00", gone)).toBe(TO_WORK);
	expect(shownTrip([], gone)).toBeUndefined();
});

describe("the stations they use most", () => {
	const [a, b, c, d, e, f] = [
		"200060",
		"200080",
		"200070",
		"200050",
		"201510",
		"204310",
	];

	it("needs five to go by", () => {
		expect(popularStops({ stops: [a, b, c, d], trips: [] }, 5)).toEqual([]);
		expect(popularStops({ stops: [a, b, c, d, e], trips: [] }, 5, a)).toEqual(
			[]
		);
	});

	it("puts the most used first, then the latest", () => {
		const stops = [a, b, c, d, e, f, b];
		expect(popularStops({ stops, trips: [] }, 5)).toEqual([b, f, e, d, c]);
		expect(popularStops({ stops, trips: [] }, 5, b)).toEqual([f, e, d, c, a]);
	});

	it("counts a trip for each day a week it runs", () => {
		const saved = { stops: [a, a, b, c, d], trips: [TO_WORK, ONCE] };
		const popular = popularStops(saved, 5);
		expect(popular).toEqual([HORNSBY, MARTIN_PLACE, a, d, c]);
	});
});
