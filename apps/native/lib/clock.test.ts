import { expect, it } from "vitest";

import { clockTime, minutesBetween } from "./clock";

const at = (time: string) => Date.parse(`2027-01-05T${time}+11:00`);

it("shows Sydney's time on a 12-hour clock", () => {
	expect(clockTime(at("07:50:00"))).toBe("7:50");
	expect(clockTime(at("13:05:00"))).toBe("1:05");
	expect(clockTime(at("00:09:00"))).toBe("12:09");
});

it("counts minutes the way a clock shows them", () => {
	expect(clockTime(at("07:49:54"))).toBe("7:49");
	expect(minutesBetween(at("07:49:54"), at("07:51:06"))).toBe(2);
});
