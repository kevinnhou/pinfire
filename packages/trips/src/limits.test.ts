import { describe, expect, it } from "vitest";

import type { Limits } from "./limits";
import { isKnown, isWithin } from "./limits";

const at = (time: string) => Date.parse(`2027-01-04T${time}:00+11:00`);
const leg = (
	mode: "intercity" | "metro" | "train" | "walk",
	departs: string,
	arrives: string
) => ({ arrives: at(arrives), departs: at(departs), mode });

const ANY: Limits = { intercity: true, longestWalk: 60, shortestChange: 0 };

describe("isWithin", () => {
	it("needs enough time to change", () => {
		const legs = [
			leg("train", "08:12", "08:35"),
			leg("metro", "08:38", "08:48"),
		];
		expect(isWithin(legs, { ...ANY, shortestChange: 3 })).toBe(true);
		expect(isWithin(legs, { ...ANY, shortestChange: 4 })).toBe(false);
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

describe("isKnown", () => {
	const stations = new Set(["hornsby", "epping", "martin-place"]);

	it("needs every station on the way", () => {
		const legs = [
			{ from: "hornsby", to: "epping" },
			{ from: "epping", to: "martin-place" },
		];
		expect(isKnown(legs, stations)).toBe(true);
		expect(
			isKnown([...legs, { from: "martin-place", to: "gosford" }], stations)
		).toBe(false);
	});
});
