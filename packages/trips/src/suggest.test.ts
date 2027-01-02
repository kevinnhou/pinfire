import { assert, describe, expect, expectTypeOf, it } from "vitest";

import mornings from "../fixtures/weekday-mornings.json";
import type { Preferences } from "./suggest";
import { follow, PREFERENCES, suggest } from "./suggest";
import { MINUTE_MS } from "./sydney-time";

const at = (time: string) => Date.parse(`2027-01-04T${time}:00+11:00`);
type Candidate = Parameters<typeof suggest>[0][number];
const journey = (
	departs: string,
	arrives: string,
	changeMissed?: string
): Candidate => ({
	arrives: at(arrives),
	arrivesIfChangeMissed: changeMissed ? at(changeMissed) : null,
	departs: at(departs),
	legs: [],
});
const NINE = at("09:00");
const EIGHT = at("08:00");

/** The suggestion, when every tight change that matters has been checked. */
const pick = (...args: Parameters<typeof suggest<Candidate>>) => {
	const found = suggest(...args);
	assert(!(found && "unchecked" in found));
	return found;
};

describe("arriving by", () => {
	const early = journey("08:00", "08:30");
	const middle = journey("08:15", "08:45");
	const last = journey("08:30", "09:00");
	const after = journey("08:45", "09:15");
	const all = [after, early, last, middle];

	it("takes the last that can be missed without being late", () => {
		expect(pick(all, "arrive-by", NINE)).toEqual({
			allowsExtra: false,
			backup: last,
			journey: middle,
			later: last,
			lateIfMissed: 0,
			reason: "has-backup",
			safe: middle,
			spare: 2,
		});
	});

	it("takes a later one once being that late is fine", () => {
		expect(pick(all, "arrive-by", NINE, { late: 10 })?.journey).toBe(middle);
		expect(pick(all, "arrive-by", NINE, { late: 15 })).toEqual({
			allowsExtra: false,
			backup: after,
			journey: last,
			later: undefined,
			lateIfMissed: 15,
			reason: "accepted-risk",
			safe: middle,
			spare: 2,
		});
	});

	it("doesn't leave earlier for a backup than the rider wants to", () => {
		const options = { backup: 10 };
		expect(pick(all, "arrive-by", NINE, options)).toMatchObject({
			journey: last,
			reason: "last-in-time",
		});
		expect(pick(all, "arrive-by", NINE, { backup: 15 })?.journey).toBe(middle);
	});

	it("allows extra time when missing it costs over 20 minutes", () => {
		const only = journey("08:00", "08:40");
		const next = (arrives: string) => [only, journey("08:30", arrives)];
		expect(pick(next("09:20"), "arrive-by", NINE)).toMatchObject({
			lateIfMissed: 20,
			reason: "only-one",
			spare: 2,
		});
		expect(pick(next("09:21"), "arrive-by", NINE)?.spare).toBe(10);
		expect(pick(next("09:21"), "arrive-by", NINE, { extra: 15 })?.spare).toBe(
			15
		);
		// Already fine with the rider, so there's nothing to guard against.
		expect(pick(next("09:21"), "arrive-by", NINE, { late: 30 })?.spare).toBe(2);
	});

	it("keeps to how early the rider likes to be, or more if it's costly", () => {
		const spare = (options: { earliness: number; extra?: number }) => [
			pick(all, "arrive-by", NINE, options)?.spare,
			pick([early], "arrive-by", NINE, options)?.spare,
		];
		expect(spare({ earliness: 0 })).toEqual([0, 10]);
		expect(spare({ earliness: 15 })).toEqual([15, 15]);
		expect(spare({ earliness: 5, extra: 0 })).toEqual([5, 5]);
	});

	it("doesn't call a train leaving at the same time a backup", () => {
		const slow = journey("08:00", "08:40");
		const fast = journey("08:00", "08:30", "09:20");
		const next = journey("08:20", "09:12");
		const found = pick([slow, fast, next], "arrive-by", NINE);
		expect(found).toMatchObject({ journey: slow, reason: "last-in-time" });
	});

	it("only counts a backup the rider can take once the train has gone", () => {
		const leg = (from: string, departs: string, arrives: string) => ({
			arrives: at(arrives),
			departs: at(departs),
			from,
			to: "b",
		});
		/** Both walk to the same station first. */
		const walking = (departs: string, boards: string, arrives: string) => ({
			...journey(departs, arrives),
			legs: [
				{ ...leg("a", departs, boards), mode: "walk" as const },
				{ ...leg("next", boards, arrives), mode: "train" as const },
			],
		});
		const direct = (departs: string, arrives: string) => ({
			...journey(departs, arrives),
			legs: [{ ...leg("a", departs, arrives), mode: "train" as const }],
		});
		const backupOf = (train: Candidate, ...others: Candidate[]) =>
			follow(train, [train, ...others], "arrive-by", NINE, {
				intercity: true,
				longestWalk: 20,
				shortestChange: 0,
			}).backup;

		const missed = walking("08:00", "08:10", "08:40");
		const during = direct("08:05", "08:45");
		// It goes before they've walked the 10 minutes back.
		const walkingBack = direct("08:15", "08:50");
		const later = direct("08:21", "08:55");
		expect(backupOf(missed, during, walkingBack, later)).toBe(later);
		// Already at that station, they can take the next one from it.
		const nextThere = walking("08:08", "08:18", "08:48");
		expect(backupOf(missed, nextThere, later)).toBe(nextThere);
	});

	const onLine = (line: string) => ({
		...last,
		legs: [
			{
				arrives: last.arrives,
				departs: last.departs,
				from: "a",
				line,
				mode: "train" as const,
				to: "b",
			},
		],
	});

	it("counts the same journey once across overlapping searches", () => {
		const train = onLine("T1");
		const repeated = structuredClone(train);
		const one = pick([train, after], "arrive-by", NINE);
		const overlap = pick([train, after, repeated], "arrive-by", NINE);
		expect(overlap).toEqual(one);
		expect(overlap?.reason).toBe("only-one");
		expect(overlap?.journey).toBe(train);
		expect(overlap?.backup).toBe(after);
	});

	it("keeps different routes with identical departure and arrival times", () => {
		const one = onLine("T1");
		const another = onLine("T9");
		const found = pick([one, structuredClone(one), another], "arrive-by", NINE);
		expect(found?.reason).toBe("last-in-time");
		expect(found?.backup).toBeUndefined();
		expect(found?.later).toBeUndefined();
	});

	it("uses the standard for a preference that's missing", () => {
		const options = { backup: undefined, late: undefined };
		expect(pick(all, "arrive-by", NINE, options)?.journey).toBe(middle);
	});

	it("says when nothing runs after it", () => {
		const only = journey("08:00", "08:40");
		const found = pick([only], "arrive-by", NINE);
		expect(found).toMatchObject({
			lateIfMissed: Number.POSITIVE_INFINITY,
			spare: 10,
		});
		expect(found?.backup).toBeUndefined();
	});

	it("takes the faster of two that leave together", () => {
		const slow = journey("08:00", "08:40");
		const fast = journey("08:00", "08:30");
		expect(pick([slow, fast], "arrive-by", NINE)?.journey).toBe(fast);
		expect(pick([fast, slow], "arrive-by", NINE)?.journey).toBe(fast);
	});

	it("finds nothing when nothing arrives in time", () => {
		expect(pick(all, "arrive-by", at("08:29"))).toBeUndefined();
		expect(pick([], "arrive-by", NINE)).toBeUndefined();
	});
});

describe("departing around", () => {
	it("takes the closest to the time set", () => {
		const before = journey("07:56", "08:26");
		const after = journey("08:05", "08:35");
		expect(pick([after, before], "depart-around", EIGHT)).toMatchObject({
			backup: after,
			journey: before,
			lateIfMissed: 9,
			reason: "closest",
		});
	});

	it("takes the later of two as close as each other", () => {
		const before = journey("07:57", "08:27");
		const after = journey("08:03", "08:33");
		expect(pick([before, after], "depart-around", EIGHT)?.journey).toBe(after);
	});

	it("leaves no earlier than the rider allows", () => {
		const before = journey("07:55", "08:25");
		const after = journey("08:20", "08:50");
		const found = [before, after];
		expect(pick(found, "depart-around", EIGHT)?.journey).toBe(before);
		expect(pick(found, "depart-around", EIGHT, { early: 0 })?.journey).toBe(
			after
		);
	});

	it("offers a later one that arrives no later, without switching to it", () => {
		const closest = journey("08:00", "09:00");
		const faster = journey("08:15", "09:00");
		const next = journey("08:30", "09:30");
		const found = [closest, faster, next];
		expect(pick(found, "depart-around", EIGHT)).toMatchObject({
			journey: closest,
			later: faster,
		});
		expect(pick(found, "depart-around", EIGHT, { late: 20 })?.journey).toBe(
			closest
		);
		expect(pick(found, "depart-around", EIGHT, { late: 30 })?.journey).toBe(
			faster
		);
	});

	it("stays closest to the time until the rider accepts some risk", () => {
		const closest = journey("08:00", "09:00");
		const faster = journey("08:15", "09:00");
		const backup = journey("08:20", "09:00");
		const found = [closest, faster, backup];
		expect(pick(found, "depart-around", EIGHT)?.journey).toBe(closest);
	});

	it("doesn't offer one that leaves at the same time as later", () => {
		const closest = journey("08:00", "09:00");
		const risky = journey("08:15", "08:50", "09:30");
		const safer = journey("08:15", "08:55");
		const next = journey("08:30", "09:05");
		const found = [closest, risky, safer, next];
		const picked = pick(found, "depart-around", EIGHT, { late: 5 });
		expect(picked?.journey).toBe(safer);
		expect(picked?.later).toBeUndefined();
	});

	it("doesn't leave earlier because of a tight change", () => {
		const before = journey("07:55", "08:30");
		const closest = journey("08:00", "08:35", "09:30");
		expect(pick([before, closest], "depart-around", EIGHT)?.journey).toBe(
			closest
		);
	});
});

describe("a train that's overtaken", () => {
	const slow = journey("07:55", "09:05");
	it("is left out when the faster one leaves within 10 minutes", () => {
		const fast = journey("08:05", "08:35");
		const found = pick([slow, fast], "depart-around", at("07:55"));
		expect(found?.journey).toBe(fast);
	});

	it("stays when the other only arrives at the same time", () => {
		const first = journey("08:00", "08:40");
		const second = journey("08:05", "08:40");
		const found = pick([first, second], "depart-around", EIGHT);
		expect(found?.journey).toBe(first);
	});

	it("stays when the faster one leaves later than that", () => {
		const fast = journey("08:06", "08:36");
		const found = pick([slow, fast], "depart-around", at("07:55"));
		expect(found?.journey).toBe(slow);
	});
});

describe("times with seconds", () => {
	const exactly = (departs: string, arrives: string) => ({
		arrives: Date.parse(`2027-01-04T${arrives}+11:00`),
		arrivesIfChangeMissed: null,
		departs: Date.parse(`2027-01-04T${departs}+11:00`),
		legs: [],
	});

	it("go by the minutes the rider sees", () => {
		// 30 minutes and 6 seconds apart, but 30 on a clock.
		const first = exactly("07:10:12", "08:27:42");
		const last = exactly("07:40:18", "08:57:36");
		expect(pick([first, last], "arrive-by", NINE)?.journey).toBe(first);
	});

	it("don't stretch the time to arrive by", () => {
		const onTime = exactly("08:00:00", "09:00:00");
		const late = exactly("08:00:00", "09:00:06");
		expect(pick([onTime], "arrive-by", NINE)?.journey).toBe(onTime);
		expect(pick([late], "arrive-by", NINE)).toBeUndefined();
		const found = pick(
			[onTime, exactly("08:20:00", "09:00:06")],
			"arrive-by",
			NINE
		);
		// It isn't in time, but the rider sees 9:00.
		expect(found?.lateIfMissed).toBe(0);
	});

	it("don't add time at the station that the rider can't see a reason for", () => {
		const only = exactly("08:00:00", "08:40:00");
		const withNext = (arrives: string) =>
			pick([only, exactly("08:30:00", arrives)], "arrive-by", NINE);
		expect(withNext("09:20:59")).toMatchObject({ lateIfMissed: 20, spare: 2 });
		expect(withNext("09:21:00")).toMatchObject({ lateIfMissed: 21, spare: 10 });
	});

	it("name the backup that's first to arrive, even by seconds", () => {
		const first = exactly("08:00:00", "08:40:00");
		const sooner = exactly("08:10:00", "08:58:12");
		const later = exactly("08:20:00", "08:58:54");
		const found = pick([first, later, sooner], "depart-around", EIGHT);
		expect(found?.backup).toBe(sooner);
	});

	it("leave out a train that's overtaken by seconds", () => {
		const slow = exactly("08:00:00", "08:58:36");
		const fast = exactly("08:05:00", "08:58:12");
		const found = pick([slow, fast], "depart-around", EIGHT);
		expect(found?.journey).toBe(fast);
	});

	it("don't stretch how late the rider accepts being", () => {
		const closest = exactly("08:00:00", "08:35:06");
		const faster = exactly("08:15:00", "08:35:00");
		const backup = exactly("08:20:00", "08:40:54");
		const accepting = (late: number) =>
			pick([closest, faster, backup], "depart-around", EIGHT, { late })
				?.journey;
		// 5 minutes and 48 seconds later than the closest one.
		expect(accepting(5)).toBe(closest);
		expect(accepting(10)).toBe(faster);
	});

	it("aren't a backup when they leave in the same minute", () => {
		const first = exactly("08:00:00", "08:40:00");
		const second = exactly("08:00:30", "08:45:00");
		expect(pick([first, second], "arrive-by", NINE)?.backup).toBeUndefined();
	});
});

describe("a tight change, arriving by", () => {
	const early = journey("08:10", "08:40");
	const last = journey("08:30", "08:59");
	const tight = (changeMissed: string) =>
		journey("08:20", "08:50", changeMissed);

	it("requires a result and legs on every journey", () => {
		type Without<K extends keyof Candidate> = Omit<Candidate, K>;
		expectTypeOf<Without<"arrivesIfChangeMissed">>().not.toExtend<Candidate>();
		expectTypeOf<Without<"legs">>().not.toExtend<Candidate>();
	});

	/** Three minutes to change, and nobody has looked at what happens after. */
	const unchecked = (departs: string, arrives: string) => ({
		...journey(departs, arrives),
		legs: [
			{
				arrives: at(arrives) - 13 * MINUTE_MS,
				departs: at(departs),
				from: "a",
				mode: "train" as const,
				to: "b",
			},
			{
				arrives: at(arrives),
				departs: at(arrives) - 10 * MINUTE_MS,
				from: "b",
				mode: "metro" as const,
				to: "c",
			},
		],
	});

	it("needs a result for any that could be the safe one", () => {
		const option = unchecked("08:30", "08:59");
		const another = unchecked("08:20", "08:55");
		expect(suggest([option], "arrive-by", NINE)).toEqual({
			unchecked: [option],
		});
		expect(suggest([early, another, option], "arrive-by", NINE)).toEqual({
			unchecked: [option, another],
		});
		const checked = { ...option, arrivesIfChangeMissed: at("09:05") };
		expect(pick([checked], "arrive-by", NINE)?.journey).toBe(checked);
	});

	it("needs no result for one that can't be picked", () => {
		const tooLate = unchecked("08:50", "09:20");
		const tooEarly = unchecked("07:30", "08:10");
		const found = pick([tooEarly, early, last, tooLate], "arrive-by", NINE, {
			late: 30,
		});
		expect(found?.journey).toBe(last);
		expect(found?.backup).toBe(tooLate);
	});

	it("needs one when departing around only if the rider accepts being late", () => {
		const closest = unchecked("08:00", "09:00");
		const faster = unchecked("08:15", "08:55");
		const found = [closest, faster];
		expect(pick(found, "depart-around", EIGHT)).toMatchObject({
			journey: closest,
			later: faster,
		});
		// With nothing after it, missing it is too much whatever the change means.
		const options = { late: 5 };
		const alone = suggest(found, "depart-around", EIGHT, options);
		expect(alone).toMatchObject({ journey: closest });
		const backed = [...found, journey("08:20", "09:03")];
		expect(suggest(backed, "depart-around", EIGHT, options)).toEqual({
			unchecked: [faster],
		});
	});

	it("distinguishes no onward service from a journey without a tight change", () => {
		const missed = {
			...tight("09:01"),
			arrivesIfChangeMissed: Number.POSITIVE_INFINITY,
		};
		const found = pick([early, missed, last], "arrive-by", NINE, {
			late: 30,
		});
		expect(found?.safe).toBe(early);
		expect(found?.journey).toBe(early);
		expect(found?.backup).toBe(missed);
	});

	it("is fine when missing it still arrives in time", () => {
		const middle = tight("09:00");
		const found = pick([early, middle, last], "arrive-by", NINE);
		expect(found?.journey).toBe(middle);
	});

	it("is avoided when missing it makes the rider late", () => {
		const found = pick([early, tight("09:01"), last], "arrive-by", NINE);
		expect(found?.journey).toBe(early);
	});

	it("counts towards how late the rider accepts being", () => {
		const middle = tight("09:05");
		// Missing this train costs 4 minutes, but missing its change costs 20.
		const end = { ...last, arrivesIfChangeMissed: at("09:20") };
		const found = [early, middle, end, journey("08:40", "09:04")];
		const accepting = (late: number) =>
			pick(found, "arrive-by", NINE, { late })?.journey;
		expect(accepting(0)).toBe(early);
		expect(accepting(5)).toBe(middle);
		expect(accepting(20)).toBe(end);
	});

	it("is taken over something that would cost more", () => {
		const middle = tight("09:05");
		const after = journey("08:50", "09:20");
		const found = pick([middle, last, after], "arrive-by", NINE);
		expect(found?.journey).toBe(middle);
	});
});

describe("the train they usually catch", () => {
	const SETTINGS = { intercity: true, longestWalk: 10, shortestChange: 2 };
	const early = journey("08:00", "08:30");
	const safe = journey("08:15", "08:45");
	const usual = journey("08:30", "08:59");
	const after = journey("08:45", "09:15");
	const all = [early, safe, usual, after];

	it("is followed over a safer one", () => {
		expect(pick(all, "arrive-by", NINE)?.journey).toBe(safe);
		expect(follow(usual, all, "arrive-by", NINE, SETTINGS)).toEqual({
			allowsExtra: false,
			backup: after,
			breaks: [],
			journey: usual,
			lateIfMissed: 15,
			minutesLate: 0,
			spare: 2,
		});
	});

	it("is still followed when it gets in late", () => {
		expect(follow(after, all, "arrive-by", NINE, SETTINGS)).toMatchObject({
			journey: after,
			minutesLate: 15,
			spare: 10,
		});
	});

	it("isn't late by seconds the rider can't see", () => {
		const arriving = (seconds: number) => {
			const train = { ...usual, arrives: NINE + seconds * 1000 };
			return follow(train, all, "arrive-by", NINE, SETTINGS);
		};
		expect(arriving(59).minutesLate).toBe(0);
		expect(arriving(60).minutesLate).toBe(1);
	});

	it("is never late when departing around a time", () => {
		expect(follow(usual, all, "depart-around", EIGHT, SETTINGS)).toMatchObject({
			lateIfMissed: 16,
			minutesLate: 0,
		});
	});

	it("says when it leaves earlier than they like, only around a time", () => {
		const breaks = (departs: string, kind: "arrive-by" | "depart-around") =>
			follow(journey(departs, "08:25"), all, kind, EIGHT, SETTINGS).breaks;
		expect(breaks("07:55", "depart-around")).toEqual([]);
		expect(breaks("07:54", "depart-around")).toEqual(["early"]);
		expect(breaks("07:54", "arrive-by")).toEqual([]);
	});

	it("allows extra time when missing it costs a lot", () => {
		const settings = { ...SETTINGS, extra: 15 };
		const found = follow(usual, [usual], "arrive-by", NINE, settings);
		expect(found).toMatchObject({
			lateIfMissed: Number.POSITIVE_INFINITY,
			spare: 15,
		});
	});
});

describe("on 42 real trips", () => {
	const trips = mornings.trips.map(({ journeys, ...trip }) => ({
		...trip,
		journeys: journeys.map(([departs = 0, arrives = 0, changeMissed]) => ({
			arrives: arrives * MINUTE_MS,
			arrivesIfChangeMissed:
				changeMissed === undefined ? null : changeMissed * MINUTE_MS,
			departs: departs * MINUTE_MS,
			legs: [],
		})),
	}));
	const mixes: Preferences[] = PREFERENCES.backup.choices.flatMap((backup) =>
		PREFERENCES.early.choices.flatMap((early) =>
			PREFERENCES.extra.choices.flatMap((extra) =>
				PREFERENCES.late.choices.map((late) => ({ backup, early, extra, late }))
			)
		)
	);

	it("accounts for missing the 8:11's change from Allawah to Central", () => {
		const trip = trips.find(
			({ from, to }) => from === "222020" && to === "200060"
		);
		assert.isDefined(trip);
		// Missing the change gets in at 8:41. The backup from Allawah is
		// still the 8:11, even when the rider needs to be there by 8:39.
		const by = (minute: number) =>
			pick(trip.journeys, "arrive-by", minute * MINUTE_MS);
		expect(by(519)).toMatchObject({
			backup: { departs: 491.5 * MINUTE_MS },
			journey: { departs: 483 * MINUTE_MS },
		});
		expect(by(521)?.journey.departs).toBe(491.5 * MINUTE_MS);
	});

	it("picks the same trains as the agreed mock-up", () => {
		for (const { around810, arriveBy9, from, journeys, to } of trips) {
			const arriving = pick(journeys, "arrive-by", 540 * MINUTE_MS);
			const departing = pick(journeys, "depart-around", 490 * MINUTE_MS);
			expect(
				[arriving?.journey.departs, departing?.journey.departs],
				`${from} to ${to}`
			).toEqual([arriveBy9 * MINUTE_MS, around810 * MINUTE_MS]);
		}
	});

	it("keeps the same explanation when a search returns the pick again", () => {
		for (const { journeys } of trips) {
			for (const option of journeys) {
				const found = pick(journeys, "arrive-by", option.arrives);
				assert.isDefined(found);
				const overlap = [...journeys, { ...found.journey }];
				expect(pick(overlap, "arrive-by", option.arrives)).toEqual(found);
			}
		}
	});

	it("keeps its promises whatever the rider changes", () => {
		for (const { journeys } of trips) {
			for (const mix of mixes) {
				const by = pick(journeys, "arrive-by", 540 * MINUTE_MS, mix);
				const around = pick(journeys, "depart-around", 490 * MINUTE_MS, mix);
				// Every one of these trips can arrive in time.
				expect(by?.journey.arrives).toBeLessThanOrEqual(540 * MINUTE_MS);
				expect(around?.journey.departs).toBeGreaterThanOrEqual(
					(490 - mix.early) * MINUTE_MS
				);
				for (const found of [by, around]) {
					if (found?.reason === "accepted-risk") {
						expect(found.lateIfMissed).toBeLessThanOrEqual(mix.late);
					} else {
						expect(found?.journey).toBe(found?.safe);
					}
				}
			}
		}
	});

	it("never takes a risk unless the rider says so", () => {
		for (const { journeys } of trips) {
			for (const mix of mixes.filter(({ late }) => late === 0)) {
				for (const kind of ["arrive-by", "depart-around"] as const) {
					const found = pick(journeys, kind, 540 * MINUTE_MS, mix);
					expect(found?.reason).not.toBe("accepted-risk");
				}
			}
		}
	});
});
