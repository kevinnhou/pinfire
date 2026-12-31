import { describe, expect, it } from "vitest";

import { readSettings } from "./settings";

const STANDARD = readSettings(null);

describe("readSettings", () => {
	it("starts with something for every setting", () => {
		expect(STANDARD).toEqual({
			appearance: "system",
			earliness: 2,
			intercity: true,
			longestWalk: 10,
			shortestChange: 2,
			smallDelays: false,
			travel: "walk",
			travelTime: 10,
		});
	});

	it("keeps what the rider chose", () => {
		const chosen = { ...STANDARD, intercity: false, travel: "drive" };
		expect(readSettings(JSON.stringify(chosen))).toEqual(chosen);
	});

	it("loses only the setting that's damaged", () => {
		const saved = { earliness: 5, shortestChange: -1, travel: "rocket" };
		expect(readSettings(JSON.stringify(saved))).toEqual({
			...STANDARD,
			earliness: 5,
		});
	});

	it("starts again when nothing saved can be read", () => {
		expect(readSettings("{")).toEqual(STANDARD);
		expect(readSettings("null")).toEqual(STANDARD);
		expect(readSettings("[]")).toEqual(STANDARD);
	});
});
