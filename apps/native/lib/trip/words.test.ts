import type { When } from "@pinfire/trips/trip";
import { assert, describe, expect, it } from "vitest";

import { readSettings } from "../settings";
import {
	at,
	changing,
	HORNSBY,
	journey,
	MARTIN_PLACE,
	ride,
	timetable,
} from "./fixtures";
import { planTrip } from "./plan";
import {
	arrivalWords,
	changeWords,
	daysWords,
	duration,
	missWords,
	pickWords,
	planWords,
	rideWords,
	tightChangeWords,
	tripWords,
	whenWords,
} from "./words";

const BY_NINE = { kind: "arrive-by", time: 540 } as const;
const MONDAY: When = { date: "2027-01-04", goal: BY_NINE };
const WEEKDAYS: When = { days: [1, 2, 3, 4, 5], goal: BY_NINE };
const AROUND_EIGHT = { kind: "depart-around", time: 480 } as const;
const NINE = at("09:00");

const plain = (text: string) => text.replaceAll("\u00A0", " ");

const planned = async (
	times: readonly (readonly [string, string])[],
	picked?: number,
	{ now = at("07:00"), when = MONDAY }: { now?: number; when?: When } = {}
) => {
	const train =
		picked === undefined ? undefined : { departs: picked, rides: [] };
	const plan = await planTrip(
		{ from: HORNSBY, to: MARTIN_PLACE, train, when },
		NINE,
		readSettings(null),
		timetable(
			times.map(([departs, arrives]) => journey(ride(departs, arrives)))
		)
	);
	assert(plan.pick !== "none");
	const read = (words: readonly { text: string }[]) =>
		plain(words.map(({ text }) => text).join(""));
	return {
		miss: plain(missWords(plan, BY_NINE, NINE, now)),
		pick: pickWords(plan),
		plan,
		words: read(planWords(plan, when, NINE)),
	};
};

describe("a plan in words", () => {
	it("says which train, where from and how early", async () => {
		const { miss, pick, words } = await planned([
			["08:04", "08:44"],
			["08:12", "08:48"],
		]);
		expect(words).toBe(
			"For the 8:04 from platform 3. Arriving at 8:44, 16 min early."
		);
		expect(pick).toBe("The 8:04, suggested");
		expect(miss).toBe("Miss the 8:04 and the 8:12 gets you there at 8:48.");
	});

	it("says right on the time within its minute, never on time", async () => {
		const { miss, words } = await planned(
			[
				["08:10", "08:50"],
				["08:20", "09:00:48"],
			],
			8 * 60 + 20
		);
		expect(words).toBe("For the 8:20 from platform 3. Arriving right on 9:00.");
		expect(miss).toBe("Nothing leaves after the 8:20.");
		const safe = await planned([
			["08:10", "08:50"],
			["08:20", "09:00:48"],
		]);
		expect(safe.miss).toBe(
			"Miss the 8:10 and the 8:20 gets you there right on 9:00."
		);
	});

	it("says when nothing gets there in time", async () => {
		const { words } = await planned([["08:30", "09:10"]]);
		expect(words).toBe(
			"Nothing gets you there by 9:00. The first is the 8:30 from platform 3, arriving at 9:10."
		);
	});

	it("never says a train due on the minute isn't there by then", async () => {
		// It's 48 seconds late, so the app doesn't count it as in time.
		const { pick, words } = await planned([["08:20", "09:00:48"]]);
		expect(pick).toBe("The 8:20");
		expect(words).toBe(
			"The first is the 8:20 from platform 3, arriving right on 9:00."
		);
	});

	it("says what's next for a rider who missed it, until that has left", async () => {
		const trains = [
			["08:04", "08:44"],
			["08:12", "08:48"],
		] as const;
		const missAt = async (time: string) =>
			(await planned(trains, 8 * 60 + 4, { now: at(time) })).miss;
		expect(await missAt("08:04")).toBe(
			"Miss the 8:04 and the 8:12 gets you there at 8:48."
		);
		expect(await missAt("08:05")).toBe(
			"Missed it? The 8:12 gets you there at 8:48."
		);
		expect(await missAt("08:12:30")).not.toBe("");
		expect(await missAt("08:13")).toBe("");
	});

	it("says why there's extra time when it couldn't check what's next", async () => {
		const { plan } = await planned([["08:20", "08:50"]], 8 * 60 + 20);
		const miss = (allowsExtra: boolean) =>
			missWords(
				{ ...plan, allowsExtra, backupIsUnchecked: true },
				BY_NINE,
				NINE,
				at("07:00")
			);
		expect(miss(false)).toBe("Couldn't check what leaves after the 8:20.");
		expect(miss(true)).toBe(
			"Couldn't check what leaves after the 8:20, so this allows extra time."
		);
	});

	it("says when their own train is late, or isn't running", async () => {
		const trains = [
			["08:10", "08:50"],
			["08:30", "10:05"],
		] as const;
		const late = await planned(trains, 8 * 60 + 30);
		expect(late.pick).toBe("The 8:30");
		expect(late.words).toBe(
			"For the 8:30 from platform 3. Arriving at 10:05, 1 h 5 min late."
		);
		const missing = await planned(trains, 8 * 60 + 15);
		expect(missing.words).toContain("Your train doesn't run that day. ");
		const usual = await planned(trains, 8 * 60 + 15, { when: WEEKDAYS });
		expect(usual.words).toContain("Your usual train doesn't run that day. ");
		const none = await planned([["08:30", "09:10"]], 8 * 60 + 15);
		expect(none.words).toBe(
			"Your train doesn't run that day. Nothing gets you there by 9:00. The first is the 8:30 from platform 3, arriving at 9:10."
		);
	});

	it("says what a listed train means for the time set", async () => {
		const { plan } = await planned([
			["08:10", "08:50"],
			["08:30", "09:10"],
		]);
		const [early, late] = plan.trains;
		expect(plain(arrivalWords(early, BY_NINE, NINE))).toBe(
			"Arriving at 8:50, 10 min early"
		);
		expect(plain(arrivalWords(late, BY_NINE, NINE))).toBe(
			"Arriving at 9:10, 10 min late"
		);
		expect(plain(arrivalWords(late, AROUND_EIGHT, at("08:00")))).toBe(
			"Arriving at 9:10"
		);
	});
});

it("describes a tight change, checked or not", () => {
	const legs = [
		ride("08:00", "08:20", { to: "206710" }),
		ride("08:23", "08:40", { from: "206710" }),
	];
	const withArrival = (arrives: number) => ({
		...journey(...legs),
		arrivalsIfMissed: new Map([[legs[1], arrives]]),
		arrivesIfChangeMissed: arrives,
	});
	const option = withArrival(at("08:52"));
	expect(changeWords(option, "206710").map(plain)).toEqual([
		"3 min to change",
		"Miss it and arrive at 8:52",
	]);
	const last = withArrival(Number.POSITIVE_INFINITY);
	expect(changeWords(last, "206710")[1]).toBe("Nothing after it");
	const unchecked = {
		...option,
		arrivalsIfMissed: new Map(),
		arrivesIfChangeMissed: null,
	};
	expect(changeWords(unchecked, "206710")[1]).toBe("Missing it isn't checked");
	expect(changeWords(option, HORNSBY)).toEqual([]);

	const sentence = (of: typeof option | typeof unchecked, run = NINE) =>
		plain(tightChangeWords(of, BY_NINE, run, at("07:00")));
	const change = "Only 3 min to change at Chatswood";
	expect(sentence(option)).toBe(
		`${change}. If you miss it, the next one gets you there at 8:52.`
	);
	expect(sentence(option, at("08:40"))).toBe(
		`${change}. If you miss it, the next one gets you there 12 min late.`
	);
	expect(sentence(last)).toBe(`${change}, with nothing after it.`);
	expect(sentence(unchecked)).toBe(
		`${change}. Couldn't check what comes after it.`
	);
});

it("says how long a ride is and where it changes", () => {
	const words = (trip: ReturnType<typeof journey>) =>
		plain(
			rideWords({
				...trip,
				arrivalsIfMissed: new Map(),
				arrivesIfChangeMissed: null,
			})
		);
	expect(words(journey(ride("08:00", "08:40")))).toBe("40 min, no changes");
	const [first, second] = changing("08:00", "08:20", "08:25", "08:40").legs;
	assert(first.mode !== "walk" && second.mode !== "walk");
	expect(words(journey(first, second))).toBe("40 min, change at Chatswood");
	expect(words(journey(first, second, ride("08:45", "09:02")))).toBe(
		"1 h 2 min, 2 changes"
	);
});

it("names the days", () => {
	expect(daysWords([5, 1, 2, 3, 4])).toBe("Weekdays");
	expect(daysWords([0, 6])).toBe("Weekends");
	expect(daysWords([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
	expect(daysWords([6])).toBe("Saturdays");
	expect(daysWords([0, 2, 1])).toBe("Mon, Tue, Sun");
	expect(daysWords([1, 2, 3, 0])).toBe("4 days a week");
});

it("says which day a trip is for", () => {
	const trip = { to: MARTIN_PLACE, when: MONDAY };
	const said = (now: number) => plain(tripWords(trip, NINE, now));
	expect(said(at("07:00"))).toBe("Martin Place by 9:00 am");
	expect(said(at("07:00") - 86_400_000)).toBe(
		"Tomorrow, Martin Place by 9:00 am"
	);
	expect(said(at("07:00") - 3 * 86_400_000)).toBe(
		"Monday, Martin Place by 9:00 am"
	);
});

it("says when a trip is for, in full", () => {
	const DAY = 86_400_000;
	const said = (daysAhead: number) =>
		plain(whenWords(MONDAY, NINE, at("07:00") - daysAhead * DAY));
	expect([0, 1, 2, 7].map(said)).toEqual([
		"Today, 9:00 am",
		"Tomorrow, 9:00 am",
		"Monday, 9:00 am",
		"Mon 4 Jan, 9:00 am",
	]);
	expect(plain(whenWords(WEEKDAYS, NINE, at("07:00")))).toBe(
		"Weekdays, 9:00 am"
	);
});

it("writes lengths of time", () => {
	expect([0, 1, 60, 65].map((minutes) => plain(duration(minutes)))).toEqual([
		"0 min",
		"1 min",
		"1 h",
		"1 h 5 min",
	]);
});
