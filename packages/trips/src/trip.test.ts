import { describe, expect, it } from "vitest";

import type { Weekday, When } from "./trip";
import { nextRun } from "./trip";

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5];
const at = (days: Weekday[], time: number): When => ({
	days,
	goal: { kind: "arrive-by", time },
});
const NINE = 9 * 60;

/** Monday 4 January 2027 is in daylight saving, 11 hours ahead of UTC. */
const sydney = (time: string) => Date.parse(`${time}+11:00`);

describe("nextRun", () => {
	it("is today while the time is still ahead", () => {
		expect(nextRun(at(WEEKDAYS, NINE), sydney("2027-01-04T08:59:59"))).toBe(
			sydney("2027-01-04T09:00:00")
		);
	});

	it("moves on once the time comes", () => {
		expect(nextRun(at(WEEKDAYS, NINE), sydney("2027-01-04T09:00:00"))).toBe(
			sydney("2027-01-05T09:00:00")
		);
	});

	it("skips days the trip doesn't run", () => {
		expect(nextRun(at(WEEKDAYS, NINE), sydney("2027-01-08T10:00:00"))).toBe(
			sydney("2027-01-11T09:00:00")
		);
	});

	it("waits a week for a trip that runs once a week", () => {
		expect(nextRun(at([1], NINE), sydney("2027-01-04T09:30:00"))).toBe(
			sydney("2027-01-11T09:00:00")
		);
	});

	it("goes by Sydney's day, not UTC's", () => {
		// Already Monday in Sydney, still Sunday in UTC.
		expect(nextRun(at([1], NINE), sydney("2027-01-04T00:10:00"))).toBe(
			sydney("2027-01-04T09:00:00")
		);
	});

	it("keeps the clock time when daylight saving ends", () => {
		expect(nextRun(at([1], NINE), sydney("2027-03-29T10:00:00"))).toBe(
			Date.parse("2027-04-05T09:00:00+10:00")
		);
	});

	it("has no next run without any days", () => {
		expect(nextRun(at([], NINE), sydney("2027-01-04T08:00:00"))).toBe(
			undefined
		);
	});

	it("runs once on a single day", () => {
		const once: When = {
			date: "2027-01-09",
			goal: { kind: "arrive-by", time: NINE },
		};
		const run = sydney("2027-01-09T09:00:00");
		expect(nextRun(once, sydney("2027-01-04T10:00:00"))).toBe(run);
		expect(nextRun(once, run - 1)).toBe(run);
		expect(nextRun(once, run)).toBe(undefined);
	});
});
