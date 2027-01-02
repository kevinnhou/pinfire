import { describe, expect, it } from "vitest";

import type { Limits } from "./limits";
import {
	arrivalIfChangeMissed,
	brokenLimits,
	connectionsOf,
	isKnown,
	isWithin,
	tightChanges,
} from "./limits";

const at = (time: string) => Date.parse(`2027-01-04T${time}:00+11:00`);
const leg = (
	mode: "intercity" | "metro" | "train" | "walk",
	departs: string,
	arrives: string
) => ({ arrives: at(arrives), departs: at(departs), mode });

const ANY: Limits = { intercity: true, longestWalk: 60, shortestChange: 0 };

describe("connectionsOf", () => {
	it("moves only connecting walks and keeps the timetable intact", () => {
		const start = leg("walk", "07:50", "07:55");
		const end = leg("walk", "08:48", "08:51");
		const first = leg("train", "08:00", "08:20");
		const next = leg("metro", "08:29", "08:45");
		const walk = leg("walk", "08:25", "08:29");
		const legs = [start, first, walk, next, end];
		const timed = connectionsOf(legs);
		expect(timed.legs).toEqual([
			start,
			first,
			leg("walk", "08:20", "08:24"),
			next,
			end,
		]);
		expect(walk.departs).toBe(at("08:25"));
		expect(timed.changes).toEqual([
			{ ready: at("08:24"), ride: next, spare: 5 },
		]);
		expect(tightChanges(legs)).toEqual([]);
		expect(
			arrivalIfChangeMissed(legs, () => {
				throw new Error("A five-minute change needs no lookup");
			})
		).toBeNull();
		expect(isWithin(legs, { ...ANY, shortestChange: 5 })).toBe(true);
	});

	it("subtracts every walk and resets at each train", () => {
		const second = leg("metro", "08:29", "08:45");
		const third = leg("train", "08:48", "09:00");
		const legs = [
			leg("train", "08:00", "08:20"),
			leg("walk", "08:21", "08:23"),
			leg("walk", "08:25", "08:28"),
			second,
			third,
		];
		expect(tightChanges(legs)).toEqual([
			{ ready: at("08:25"), ride: second, spare: 4 },
			{ ready: at("08:45"), ride: third, spare: 3 },
		]);
		expect(isWithin(legs, { ...ANY, shortestChange: 4 })).toBe(false);
		const worst = arrivalIfChangeMissed(legs, (ride) =>
			ride === second ? at("09:20") : at("09:10")
		);
		expect(worst).toBe(at("09:20"));
		expect(
			arrivalIfChangeMissed(legs, (ride) =>
				ride === third ? Number.POSITIVE_INFINITY : at("09:20")
			)
		).toBe(Number.POSITIVE_INFINITY);
	});
});

describe("isWithin", () => {
	it("needs enough time to change", () => {
		const legs = [
			leg("train", "08:12", "08:35"),
			leg("metro", "08:38", "08:48"),
		];
		expect(isWithin(legs, { ...ANY, shortestChange: 3 })).toBe(true);
		expect(isWithin(legs, { ...ANY, shortestChange: 4 })).toBe(false);
	});

	it("counts time to change in the minutes the rider sees", () => {
		const until = (departs: string) => [
			{ ...leg("train", "08:12", "08:35"), arrives: at("08:35") + 36_000 },
			{ ...leg("metro", departs, "08:48"), departs: at(departs) + 6000 },
		];
		// 2 min 30 s and 4 min 30 s, but 3 and 5 on a clock.
		expect(isWithin(until("08:38"), { ...ANY, shortestChange: 3 })).toBe(true);
		expect(isWithin(until("08:38"), { ...ANY, shortestChange: 4 })).toBe(false);
		expect(tightChanges(until("08:39"))).toHaveLength(1);
		expect(tightChanges(until("08:40"))).toEqual([]);
	});

	it("doesn't count a walk between stations as time to change", () => {
		const legs = [
			leg("train", "08:00", "08:20"),
			leg("walk", "08:20", "08:29"),
			leg("metro", "08:33", "08:40"),
		];
		expect(isWithin(legs, { ...ANY, shortestChange: 4 })).toBe(true);
		expect(isWithin(legs, { ...ANY, shortestChange: 5 })).toBe(false);
	});

	it("needs no time to change around a walk at either end", () => {
		const legs = [
			leg("walk", "08:00", "08:06"),
			leg("metro", "08:06", "08:20"),
			leg("walk", "08:20", "08:24"),
		];
		expect(isWithin(legs, { ...ANY, shortestChange: 10 })).toBe(true);
	});

	it("turns down a walk that's too long", () => {
		const legs = [
			leg("metro", "08:00", "08:20"),
			leg("walk", "08:20", "08:24"),
		];
		expect(isWithin(legs, { ...ANY, longestWalk: 4 })).toBe(true);
		expect(isWithin(legs, { ...ANY, longestWalk: 0 })).toBe(false);
	});

	it("leaves out intercity trains when asked", () => {
		const legs = [leg("intercity", "07:52", "08:55")];
		expect(isWithin(legs, ANY)).toBe(true);
		expect(isWithin(legs, { ...ANY, intercity: false })).toBe(false);
	});
});

describe("brokenLimits", () => {
	it("names every limit a journey goes past", () => {
		const legs = [
			leg("intercity", "08:00", "08:20"),
			leg("walk", "08:20", "08:29"),
			leg("metro", "08:31", "08:40"),
		];
		expect(brokenLimits(legs, ANY)).toEqual([]);
		expect(
			brokenLimits(legs, {
				intercity: false,
				longestWalk: 8,
				shortestChange: 3,
			})
		).toEqual(["intercity", "longestWalk", "shortestChange"]);
	});
});

describe("isKnown", () => {
	const stations = ["hornsby", "epping", "martin-place"];
	const isStation = (id: string) => stations.includes(id);

	it("needs every station on the way", () => {
		const legs = [
			{ from: "hornsby", to: "epping" },
			{ from: "epping", to: "martin-place" },
		];
		expect(isKnown(legs, isStation)).toBe(true);
		expect(
			isKnown([...legs, { from: "martin-place", to: "gosford" }], isStation)
		).toBe(false);
	});
});
