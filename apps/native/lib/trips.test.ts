import { expect, it } from "vitest";

import { at, HORNSBY, MARTIN_PLACE } from "./trip/fixtures";
import type { SavedTrip } from "./trips";
import { currentRun, readTrips, upNext } from "./trips";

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

it("shows the trip that comes up first", () => {
	const trips = [TO_WORK, HOME];
	expect(upNext(trips, at("07:00"))?.trip).toBe(TO_WORK);
	expect(upNext(trips, at("10:00"))?.trip).toBe(HOME);
	expect(upNext(trips, at("20:00"))?.trip).toBe(TO_WORK);
	expect(upNext([], at("07:00"))).toBeUndefined();
});
