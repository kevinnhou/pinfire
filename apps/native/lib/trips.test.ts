import { expect, it } from "vitest";

import { at, HORNSBY, MARTIN_PLACE } from "./trip/fixtures";
import type { PickedTrip, SavedTrip } from "./trips";
import { currentRun, inOrder, readTrips, shownTrip } from "./trips";

const TO_WORK: SavedTrip = {
	days: [1, 2, 3, 4, 5],
	from: HORNSBY,
	goal: { kind: "arrive-by", time: 540 },
	id: "a",
	to: MARTIN_PLACE,
	usual: 492,
};
const HOME: SavedTrip = {
	days: [1, 2, 3, 4, 5],
	from: MARTIN_PLACE,
	goal: { kind: "depart-around", time: 1050 },
	id: "b",
	to: HORNSBY,
};

it("reads back what was saved", () => {
	const trips = [TO_WORK, HOME];
	expect(readTrips(JSON.stringify({ trips }))).toEqual({ trips });
});

it("keeps the good trips beside a damaged one", () => {
	const damaged = [
		{ ...TO_WORK, days: [] },
		{ ...TO_WORK, from: "nowhere" },
		{ ...TO_WORK, goal: { kind: "arrive-by", time: 1440 } },
		null,
	];
	const saved = JSON.stringify({ trips: [...damaged, HOME] });
	expect(readTrips(saved).trips).toEqual([HOME]);
	for (const nothing of [null, "", "{", "[]", '{"trips":1}']) {
		expect(readTrips(nothing)).toEqual({ trips: [] });
	}
});

it("keeps a trip but not a damaged usual train", () => {
	const saved = JSON.stringify({ trips: [{ ...TO_WORK, usual: "8:12" }] });
	expect(readTrips(saved).trips).toEqual([{ ...TO_WORK, usual: undefined }]);
});

it("moves on once a trip is over", () => {
	const morning = at("08:59");
	expect(currentRun(TO_WORK, morning)).toBe(at("09:00"));
	expect(currentRun(TO_WORK, at("09:00"))).toBe(at("09:00") + 86_400_000);
	// The train around 5:30 may not have left yet.
	expect(currentRun(HOME, at("17:45"))).toBe(at("17:30"));
	expect(currentRun(HOME, at("18:00"))).toBe(at("17:30") + 86_400_000);
});

const shownAt = (time: string, picked: PickedTrip | null = null) =>
	shownTrip(inOrder([TO_WORK, HOME], at(time)), picked)?.trip;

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
	const work = { id: TO_WORK.id, insteadOf: at("17:30") - 86_400_000 };
	expect(shownAt("10:00", work)).toBe(HOME);
});

it("goes back to the first trip when the one they switched to is deleted", () => {
	const gone = { id: "gone", insteadOf: at("09:00") };
	expect(shownAt("07:00", gone)).toBe(TO_WORK);
	expect(shownTrip([], gone)).toBeUndefined();
});
