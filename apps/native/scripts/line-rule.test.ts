import { describe, expect, it } from "vitest";

import { isRegularService, toDateKey } from "./line-rule";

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
