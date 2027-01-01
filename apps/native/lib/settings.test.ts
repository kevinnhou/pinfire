import { describe, expect, it } from "vitest";

import { readSettings, toSave } from "./settings";

const STANDARD = readSettings(null);

describe("readSettings", () => {
	it("starts with something for every setting", () => {
		expect(STANDARD).toEqual({
			appearance: "system",
			arriveEarly: 0,
			backup: 30,
			earliness: 2,
			early: 5,
			extra: 10,
			intercity: true,
			longestWalk: 10,
			playbackSpeed: "normal",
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
		const saved = {
			backup: 25,
			earliness: 5,
			shortestChange: -1,
			travel: "rocket",
		};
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

describe("toSave", () => {
	it("keeps only what the rider changed", () => {
		expect(toSave(STANDARD)).toEqual({});
		expect(toSave({ ...STANDARD, backup: 0, intercity: false })).toEqual({
			backup: 0,
			intercity: false,
		});
	});

	it("comes back as it was", () => {
		const chosen = {
			...STANDARD,
			extra: 0,
			playbackSpeed: "faster",
			travel: "drive",
		} as const;
		expect(readSettings(JSON.stringify(toSave(chosen)))).toEqual(chosen);
	});
});
