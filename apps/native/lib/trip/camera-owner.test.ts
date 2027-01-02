import type { Trip } from "@pinfire/trips/trip";
import { expect, it } from "vitest";

import type { Owner, Subject } from "./camera-owner";
import { ownerFor } from "./camera-owner";
import { CHATSWOOD, HORNSBY, MARTIN_PLACE } from "./fixtures";

const TO_WORK: Trip = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 540 } },
};
const LATER = { ...TO_WORK.when, goal: { ...TO_WORK.when.goal, time: 600 } };
const EIGHT = { departs: 480, rides: [] };

const planning = (trip: Trip): Subject => ({ trip, view: "planning" });
const NEW: Owner = { by: "nobody" };
const MOVED: Owner = { by: "rider", subject: planning(TO_WORK) };

it("gives the app the map when there's a trip to show", () => {
	expect(ownerFor(NEW, planning(TO_WORK)).by).toBe("app");
	expect(ownerFor({ by: "rider" }, planning(TO_WORK)).by).toBe("app");
});

it("leaves the map with a rider who moved it while trains load", () => {
	expect(ownerFor(MOVED, planning(TO_WORK)).by).toBe("rider");
});

it("lets the app aim again while the rider hasn't moved the map", () => {
	const owner = ownerFor(NEW, planning(TO_WORK));
	expect(ownerFor(owner, planning(TO_WORK)).by).toBe("app");
});

it("moves to another station, or another train for the same time", () => {
	const other = { ...TO_WORK, to: CHATSWOOD };
	expect(ownerFor(MOVED, planning(other)).by).toBe("app");
	const picked = ownerFor(MOVED, planning({ ...TO_WORK, train: EIGHT }));
	expect(picked.by).toBe("app");
	const unpicked = ownerFor({ ...picked, by: "rider" }, planning(TO_WORK));
	expect(unpicked.by).toBe("app");
});

it("doesn't move for another time, even if that undoes the train", () => {
	const picked = planning({ ...TO_WORK, train: EIGHT });
	const later = planning({ ...TO_WORK, when: LATER });
	expect(ownerFor(MOVED, later).by).toBe("rider");
	expect(ownerFor({ by: "rider", subject: picked }, later).by).toBe("rider");
});

it("shows the trip again in another place or for another day", () => {
	const saved = { trip: TO_WORK, view: "work monday" };
	expect(ownerFor(MOVED, saved).by).toBe("app");
	const next = { ...saved, view: "work tuesday" };
	expect(ownerFor({ by: "rider", subject: saved }, next).by).toBe("app");
});

it("shows the same trip again after it's been closed", () => {
	const closed = ownerFor(MOVED);
	expect(ownerFor(closed, planning(TO_WORK)).by).toBe("app");
});

it("is nobody's only until there's been a trip", () => {
	expect(ownerFor(NEW).by).toBe("nobody");
	expect(ownerFor(ownerFor(NEW, planning(TO_WORK))).by).toBe("app");
});
