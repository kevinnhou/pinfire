import { describe, expect, it } from "vitest";

import { suggest } from "./suggest";

const at = (time: string) => Date.parse(`2027-01-04T${time}:00+11:00`);
const journey = (departs: string, arrives: string) => ({
	arrives: at(arrives),
	departs: at(departs),
});

// Tallawong to Newtown. Changing at Epping leaves earlier for the same arrival.
const viaEpping = journey("07:21", "08:25");
const viaCentral = journey("07:33", "08:25");
const later = journey("07:49", "08:52");
const all = [later, viaEpping, viaCentral];

const lastMinute = { risk: "last-minute" } as const;
const safe = { risk: "safe" } as const;
const balanced = { risk: "balanced" } as const;

// Arriving by 9:00. Y is the last that fits, and missing it means taking Z.
const arriveBy = (zArrives: string) => {
	const x = journey("08:00", "08:40");
	const y = journey("08:20", "08:55");
	const z = journey("08:40", zArrives);
	return { all: [z, y, x], x, y };
};

// Around 8:00. P arrives first, and missing it means taking R. F is a little
// slower, leaves 3 minutes early and has P as its backup.
const departAround = (rArrives: string) => {
	const f = journey("07:57", "09:03");
	const p = journey("08:00", "09:00");
	const r = journey("08:30", rArrives);
	return { all: [r, p, f], f, p };
};

describe("suggest, arriving by", () => {
	it("leaves as late as it can and still arrives in time", () => {
		expect(suggest(all, "arrive-by", at("09:00"), lastMinute)).toBe(later);
		expect(suggest(all, "arrive-by", at("08:52"), lastMinute)).toBe(later);
		expect(suggest(all, "arrive-by", at("08:51"), lastMinute)).toBe(viaCentral);
	});

	it("takes the one that arrives first when two leave together", () => {
		const slow = journey("08:00", "08:40");
		const fast = journey("08:00", "08:30");
		expect(suggest([slow, fast], "arrive-by", at("09:00"), lastMinute)).toBe(
			fast
		);
		expect(suggest([fast, slow], "arrive-by", at("09:00"), lastMinute)).toBe(
			fast
		);
	});

	it("takes the last to leave only on last-minute when its backup is 10 minutes late", () => {
		const { all: found, x, y } = arriveBy("09:10");
		expect(suggest(found, "arrive-by", at("09:00"), lastMinute)).toBe(y);
		expect(suggest(found, "arrive-by", at("09:00"), balanced)).toBe(y);
		expect(suggest(found, "arrive-by", at("09:00"), safe)).toBe(x);
	});

	it("leaves earlier on balanced when its backup is 11 minutes late", () => {
		const { all: found, x, y } = arriveBy("09:11");
		expect(suggest(found, "arrive-by", at("09:00"), lastMinute)).toBe(y);
		expect(suggest(found, "arrive-by", at("09:00"), balanced)).toBe(x);
		expect(suggest(found, "arrive-by", at("09:00"), safe)).toBe(x);
	});

	it("allows no cost at all on safe", () => {
		const { all: found, x, y } = arriveBy("09:01");
		expect(suggest(found, "arrive-by", at("09:00"), safe)).toBe(x);
		expect(suggest(found, "arrive-by", at("09:00"), balanced)).toBe(y);
	});

	it("is balanced by default", () => {
		const { all: found, x } = arriveBy("09:11");
		expect(suggest(found, "arrive-by", at("09:00"))).toBe(x);
	});

	it("ignores how early a train may leave", () => {
		const { all: found, y } = arriveBy("09:10");
		expect(suggest(found, "arrive-by", at("09:00"), { earlyMinutes: 0 })).toBe(
			y
		);
		expect(suggest(found, "arrive-by", at("09:00"), { earlyMinutes: 60 })).toBe(
			y
		);
	});

	it("suggests nothing when nothing arrives in time", () => {
		expect(suggest(all, "arrive-by", at("08:00"))).toBeUndefined();
		expect(suggest(all, "arrive-by", at("08:24"), lastMinute)).toBeUndefined();
	});
});

describe("suggest, departing around", () => {
	it("arrives first, then leaves the latest, on last-minute", () => {
		expect(suggest(all, "depart-around", at("07:21"), lastMinute)).toBe(
			viaCentral
		);
	});

	it("avoids a train whose backup is much later on safe and balanced", () => {
		expect(suggest(all, "depart-around", at("07:21"), safe)).toBe(viaEpping);
		expect(suggest(all, "depart-around", at("07:21"), balanced)).toBe(
			viaEpping
		);
	});

	it("takes the fastest on balanced when its backup is 10 minutes late", () => {
		const { all: found, f, p } = departAround("09:10");
		expect(suggest(found, "depart-around", at("08:00"), lastMinute)).toBe(p);
		expect(suggest(found, "depart-around", at("08:00"), balanced)).toBe(p);
		expect(suggest(found, "depart-around", at("08:00"), safe)).toBe(f);
	});

	it("takes a safer one on balanced when its backup is 11 minutes late", () => {
		const { all: found, f, p } = departAround("09:11");
		expect(suggest(found, "depart-around", at("08:00"), lastMinute)).toBe(p);
		expect(suggest(found, "depart-around", at("08:00"), balanced)).toBe(f);
		expect(suggest(found, "depart-around", at("08:00"), safe)).toBe(f);
	});

	it("is balanced by default", () => {
		const { all: found, f } = departAround("09:11");
		expect(suggest(found, "depart-around", at("08:00"))).toBe(f);
	});

	it("counts a slow train's own arrival, even when an express follows", () => {
		const slow = journey("07:55", "09:30");
		const normal = journey("08:00", "09:00");
		const next = journey("08:10", "09:15");
		const found = [next, slow, normal];
		expect(suggest(found, "depart-around", at("08:00"), safe)).toBe(normal);
		expect(suggest(found, "depart-around", at("08:00"), balanced)).toBe(normal);
	});

	it("takes the lowest cost when none is within the limit", () => {
		const first = journey("08:00", "09:00");
		const second = journey("08:10", "09:40");
		const third = journey("08:20", "09:30");
		const found = [first, second, third];
		// first: 30 min, second: 40, third: has no backup.
		expect(suggest(found, "depart-around", at("08:00"), safe)).toBe(first);
		expect(suggest(found, "depart-around", at("08:00"), balanced)).toBe(first);
	});

	it("may leave up to 5 minutes early by default", () => {
		const early = journey("07:55", "09:00");
		const onTime = journey("08:10", "09:30");
		const tooEarly = journey("07:54", "08:30");
		expect(
			suggest([onTime, early], "depart-around", at("08:00"), lastMinute)
		).toBe(early);
		expect(
			suggest([onTime, tooEarly], "depart-around", at("08:00"), lastMinute)
		).toBe(onTime);
	});

	it("takes the early limit from the rider", () => {
		const early = journey("07:58", "09:00");
		const earlier = journey("07:57", "08:50");
		const onTime = journey("08:10", "09:30");
		const found = [onTime, early, earlier];
		const options = { earlyMinutes: 2, risk: "last-minute" } as const;
		expect(suggest(found, "depart-around", at("08:00"), options)).toBe(early);
		expect(
			suggest(found, "depart-around", at("08:00"), {
				...options,
				earlyMinutes: 3,
			})
		).toBe(earlier);
		expect(
			suggest(found, "depart-around", at("08:00"), {
				...options,
				earlyMinutes: 0,
			})
		).toBe(onTime);
	});

	it("suggests nothing when nothing is allowed", () => {
		expect(suggest(all, "depart-around", at("08:00"))).toBeUndefined();
		expect(suggest(all, "depart-around", at("07:54"), lastMinute)).toBe(later);
		expect(
			suggest(all, "depart-around", at("07:55"), lastMinute)
		).toBeUndefined();
		expect(suggest([], "depart-around", at("08:00"))).toBeUndefined();
		expect(suggest([], "arrive-by", at("08:00"))).toBeUndefined();
	});
});

describe("suggest, without a known backup", () => {
	it("is accepted only on last-minute", () => {
		const first = journey("08:00", "08:40");
		const last = journey("08:20", "08:55");
		const found = [last, first];
		expect(suggest(found, "arrive-by", at("09:00"), lastMinute)).toBe(last);
		expect(suggest(found, "arrive-by", at("09:00"), balanced)).toBe(first);
		expect(suggest(found, "arrive-by", at("09:00"), safe)).toBe(first);
	});

	it("still suggests a single journey on every choice", () => {
		const only = journey("08:00", "08:40");
		for (const risk of ["safe", "balanced", "last-minute"] as const) {
			expect(suggest([only], "arrive-by", at("09:00"), { risk })).toBe(only);
			expect(suggest([only], "depart-around", at("08:00"), { risk })).toBe(
				only
			);
		}
	});

	it("falls back to the order when several have none", () => {
		const slow = journey("08:00", "08:40");
		const fast = journey("08:00", "08:30");
		for (const found of [
			[slow, fast],
			[fast, slow],
		]) {
			expect(suggest(found, "arrive-by", at("09:00"), safe)).toBe(fast);
			expect(suggest(found, "depart-around", at("08:00"), safe)).toBe(fast);
		}
	});

	it("doesn't take a journey leaving at the same time as a backup", () => {
		const first = journey("08:00", "08:50");
		const second = journey("08:10", "08:55");
		const twin = journey("08:10", "08:30");
		expect(
			suggest([twin, second, first], "arrive-by", at("09:00"), balanced)
		).toBe(first);
	});
});
