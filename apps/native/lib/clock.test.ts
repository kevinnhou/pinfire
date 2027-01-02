import { afterEach, expect, it } from "vitest";

import { clockTime, minutesBetween, pickedTime, setClock } from "./clock";

const at = (time: string) => Date.parse(`2027-01-05T${time}+11:00`);

afterEach(() => setClock({ is24Hour: false }));

it("shows Sydney's time on a 12-hour clock", () => {
	expect(clockTime(at("07:50:00"))).toBe("7:50");
	expect(clockTime(at("13:05:00"))).toBe("1:05");
	expect(clockTime(at("00:09:00"))).toBe("12:09");
});

it("counts minutes the way a clock shows them", () => {
	expect(clockTime(at("07:49:54"))).toBe("7:49");
	expect(minutesBetween(at("07:49:54"), at("07:51:06"))).toBe(2);
});

it("says am or pm for a time the rider picks", () => {
	expect([0, 540, 720, 1050].map(pickedTime)).toEqual([
		"12:00\u00A0am",
		"9:00\u00A0am",
		"12:00\u00A0pm",
		"5:30\u00A0pm",
	]);
});

it("shows every time the 24-hour way when the phone does", () => {
	setClock({ is24Hour: true });
	expect(
		["00:09:00", "07:50:00", "12:00:00", "13:05:00"].map((time) =>
			clockTime(at(time))
		)
	).toEqual(["00:09", "07:50", "12:00", "13:05"]);
	expect([0, 540, 1050].map(pickedTime)).toEqual(["00:00", "09:00", "17:30"]);
});
