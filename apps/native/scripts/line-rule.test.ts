import { describe, expect, it } from "vitest";

import { applyLineOverrides, isRegularService, toDateKey } from "./line-rule";

// Four weeks from a Monday.
const window = Array.from(
	{ length: 28 },
	(_, i) => new Date(Date.UTC(2027, 0, 4 + i))
);
const weekdays = window.filter((date) => date.getUTCDay() % 6 !== 0);
const weekends = window.filter((date) => date.getUTCDay() % 6 === 0);
const calling = (dates: Date[], perDay: number) =>
	new Map(dates.map((date) => [toDateKey(date), perDay]));

describe("isRegularService", () => {
	it("counts a line that runs most weekdays", () => {
		expect(isRegularService(calling(weekdays.slice(3), 40), window)).toBe(true);
	});

	it("ignores a diversion lasting a few days", () => {
		expect(isRegularService(calling(weekdays.slice(0, 5), 100), window)).toBe(
			false
		);
	});

	it("ignores weekend trackwork, however often it happens", () => {
		expect(isRegularService(calling(weekends, 100), window)).toBe(false);
	});

	it("ignores a stray train or two each day", () => {
		expect(isRegularService(calling(weekdays, 2), window)).toBe(false);
	});
});

describe("regular lines after exclusions", () => {
	const olympicPark = (...lines: string[]) => ({
		id: "212710",
		lat: -33.85,
		lon: 151.07,
		lines,
		name: "Olympic Park",
	});

	it("stops and names Olympic Park if the excluded T1 was its only line", () => {
		const station = olympicPark("T1");
		expect(() => applyLineOverrides(new Map([[station.id, station]]))).toThrow(
			"Olympic Park"
		);
	});

	it("keeps the regular T7 service when excluding T1", () => {
		const station = olympicPark("T1", "T7");
		applyLineOverrides(new Map([[station.id, station]]));
		expect(station.lines).toEqual(["T7"]);
	});
});
