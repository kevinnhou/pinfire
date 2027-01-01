import { describe, expect, it } from "vitest";

import { fromSydney, toSydney } from "./sydney-time";

const utc = (time: string) => Date.parse(`${time}Z`);

describe("Sydney time", () => {
	it.each([
		["daylight saving", "2027-01-03T21:21:00", "2027-01-04T08:21:00"],
		["standard time", "2027-07-04T22:21:00", "2027-07-05T08:21:00"],
		["midnight", "2027-01-03T13:00:00", "2027-01-04T00:00:00"],
		["part of a second", "2027-01-03T21:21:00.123", "2027-01-04T08:21:00.123"],
	])("goes both ways: %s", (_, moment, clock) => {
		expect(toSydney(utc(moment))).toBe(utc(clock));
		expect(fromSydney(utc(clock))).toBe(utc(moment));
	});

	it("takes the first 2:30 when clocks go back", () => {
		expect(fromSydney(utc("2027-04-04T02:30:00"))).toBe(
			utc("2027-04-03T15:30:00")
		);
	});

	it("moves a skipped 2:30 to 3:30", () => {
		const moment = fromSydney(utc("2027-10-03T02:30:00"));
		expect(toSydney(moment)).toBe(utc("2027-10-03T03:30:00"));
	});
});
