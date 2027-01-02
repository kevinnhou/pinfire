import type { Journey, Walk } from "@pinfire/trips/journey";
import type { Goal, Trip } from "@pinfire/trips/trip";
import { assert, describe, expect, it, vi } from "vitest";

import { clockTime, minuteOfDay } from "../clock";
import { withWhen } from "../draft";
import { readSettings } from "../settings";
import {
	at,
	CHATSWOOD,
	changing,
	HORNSBY,
	journey,
	MARTIN_PLACE,
	ride,
	timetable,
} from "./fixtures";
import { planTrip, trainKey, trainOf, tripToSave } from "./plan";
import type { Find } from "./search";
import { SearchError } from "./search";

const QUARTER_HOURLY = [
	["07:15", "07:55"],
	["07:30", "08:10"],
	["07:45", "08:25"],
	["08:00", "08:40"],
	["08:15", "08:55"],
	["08:30", "09:10"],
	["08:45", "09:25"],
	["09:00", "09:40"],
	["09:15", "09:55"],
].map(([departs, arrives]) => journey(ride(departs, arrives)));

const tripFor = (kind: Goal["kind"], time: number): Trip => ({
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind, time } },
});
const BY_NINE = tripFor("arrive-by", 9 * 60);
const AROUND_EIGHT = tripFor("depart-around", 8 * 60);
/** With a train they picked, when it isn't known which way it went. */
const on = (departs: number, trip = BY_NINE): Trip => ({
	...trip,
	train: { departs, rides: [] },
});

const plan = async (
	trip: Trip,
	find = timetable(QUARTER_HOURLY),
	saved: object = {},
	earliest?: number
) => {
	const hour = `${String(trip.when.goal.time / 60).padStart(2, "0")}:00`;
	const settings = readSettings(JSON.stringify(saved));
	const planned = await planTrip(trip, at(hour), settings, find, earliest);
	return planned;
};

const found = async (...args: Parameters<typeof plan>) => {
	const planned = await plan(...args);
	assert(planned.pick !== "none");
	return planned;
};
const timesOf = (trains: readonly { departs: number }[]) =>
	trains.map(({ departs }) => clockTime(departs));

describe("without a usual train", () => {
	it("picks the one with another in time behind it", async () => {
		const planned = await found(BY_NINE);
		expect(planned.pick).toBe("safe");
		expect(planned.journey.departs).toBe(at("08:00"));
		expect(planned.backup?.departs).toBe(at("08:15"));
		expect(planned.lateIfMissed).toBe(0);
	});

	it("never suggests or lists a train that has left", async () => {
		const now = at("08:05");
		const late = await found(BY_NINE, undefined, {}, now);
		expect(late.journey.departs).toBe(at("08:15"));
		expect(timesOf(late.trains)).toEqual(["8:15", "8:30", "8:45", "9:00"]);
		const around = await found(AROUND_EIGHT, undefined, {}, now);
		expect(around.journey.departs).toBeGreaterThan(now);
	});

	it("says which one it suggests, even when they pick another", async () => {
		const { journey: theirs, suggested } = await found(on(7 * 60 + 45));
		expect(theirs.departs).toBe(at("07:45"));
		expect(suggested?.departs).toBe(at("08:00"));
	});

	it("lists the trains around it, late ones too", async () => {
		const { trains } = await found(BY_NINE);
		expect(timesOf(trains)).toEqual([
			"7:30",
			"7:45",
			"8:00",
			"8:15",
			"8:30",
			"8:45",
		]);
	});

	it("gets there as early as the rider likes, if it can", async () => {
		const early = { arriveEarly: 10 };
		const planned = await found(BY_NINE, timetable(QUARTER_HOURLY), early);
		expect(planned.journey.departs).toBe(at("07:45"));

		const only = timetable([journey(ride("08:15", "08:55"))]);
		const closest = await found(BY_NINE, only, early);
		expect(closest.pick).toBe("safe");
		expect(closest.journey.departs).toBe(at("08:15"));
	});

	it("gives the first to arrive when none is in time", async () => {
		const late = timetable([
			journey(ride("08:30", "09:10")),
			journey(ride("08:45", "09:25")),
		]);
		const planned = await found(BY_NINE, late);
		expect(planned.pick).toBe("too-late");
		expect(planned.minutesLate).toBe(10);
	});

	it("takes the closest around a time, if only just before it", async () => {
		const planned = await found(AROUND_EIGHT);
		expect(planned.journey.departs).toBe(at("08:00"));
	});

	describe("between stations with one every other minute", () => {
		const clock = (minutes: number) => `08:${String(minutes).padStart(2, "0")}`;
		const often = timetable(
			Array.from({ length: 20 }, (_, index) => index * 2).map((minute) =>
				journey(ride(clock(minute), clock(minute + 5)))
			)
		);
		const aroundTwenty = (find: typeof often, early = 15) =>
			planTrip(
				tripFor("depart-around", 8 * 60 + 20),
				at("08:20"),
				readSettings(JSON.stringify({ early })),
				find
			);
		const failing: typeof often = (search) =>
			search.at > at("08:16")
				? Promise.reject(new SearchError("network"))
				: often(search);

		it("still takes the closest, and knows every one around it", async () => {
			const planned = await aroundTwenty(often);
			assert(planned.pick !== "none");
			expect(planned.journey.departs).toBe(at("08:20"));
			expect(planned.backup?.departs).toBe(at("08:22"));
			expect(timesOf(planned.trains)).toEqual([
				"8:16",
				"8:18",
				"8:20",
				"8:22",
				"8:24",
				"8:26",
			]);
		});

		it("only needs the searches up to the time to tell which is closest", async () => {
			await expect(aroundTwenty(failing)).rejects.toThrow(SearchError);
			// From 8:10, the first one reaches the 8:20.
			const planned = await aroundTwenty(failing, 10);
			assert(planned.pick !== "none");
			expect(planned.journey.departs).toBe(at("08:20"));
			expect(planned.backup).toBeUndefined();
			expect(planned.gap).toBe("network");
		});
	});

	it("finds a backup the rider can still reach from where they've walked", async () => {
		const metro = ride("08:29", "08:55", { from: CHATSWOOD, mode: "metro" });
		const walk: Walk = {
			arrives: at("08:29"),
			departs: at("08:20"),
			from: HORNSBY,
			mode: "walk",
			path: [],
			to: CHATSWOOD,
		};
		const walking: Journey = {
			arrives: metro.arrives,
			departs: walk.departs,
			legs: [walk, metro],
		};
		const others = [22, 24, 26, 30, 34, 42, 46].map((minute) =>
			journey(ride(`08:${minute}`, `09:${minute}`))
		);
		const planned = await planTrip(
			tripFor("depart-around", 8 * 60 + 20),
			at("08:20"),
			readSettings(null),
			timetable([walking, ...others])
		);
		assert(planned.pick !== "none");
		expect(planned.journey.legs).toBe(walking.legs);
		expect(planned.backup?.departs).toBe(at("08:42"));
	});

	it("looks for a backup to the one it takes, not one that's overtaken", async () => {
		const slow = [1, 3, 5, 7, 9].map((minute) =>
			journey(ride(`08:0${minute}`, "09:20"))
		);
		const fast = journey(ride("08:10", "08:50"));
		const next = journey(ride("08:12", "08:55"));
		const find = timetable([...slow, fast, next]);
		const planned = await found(AROUND_EIGHT, find);
		expect(planned.journey.departs).toBe(at("08:10"));
		expect(planned.backup?.departs).toBe(at("08:12"));
	});

	it("looks past the ones their settings rule out", async () => {
		const mixed = Array.from({ length: 12 }, (_, index) => index).map((index) =>
			journey(
				ride(`08:${10 + index * 2}`, `08:${20 + index * 2}`, {
					mode: index < 8 ? "intercity" : "train",
				})
			)
		);
		const find = timetable(mixed);
		const planned = await found(AROUND_EIGHT, find, { intercity: false });
		expect(timesOf(planned.trains)).toEqual(["8:26", "8:28", "8:30", "8:32"]);
		expect(
			await plan(AROUND_EIGHT, timetable(mixed.slice(0, 8)), {
				intercity: false,
			})
		).toEqual({
			pick: "none",
			ruledOut: true,
		});
	});

	it("says when there's no train, and when the settings rule them out", async () => {
		expect(await plan(BY_NINE, timetable([]))).toEqual({
			pick: "none",
			ruledOut: false,
		});
		const intercity = timetable([
			journey(ride("08:00", "08:40", { mode: "intercity" })),
		]);
		expect(await plan(BY_NINE, intercity, { intercity: false })).toEqual({
			pick: "none",
			ruledOut: true,
		});
		// It has gone, which isn't down to the settings.
		const gone = timetable([journey(ride("08:00", "08:40"))]);
		expect(await plan(BY_NINE, gone, {}, at("08:10"))).toEqual({
			pick: "none",
			ruledOut: false,
		});
	});

	it("fails when the timetable can't be reached", async () => {
		const offline = () => Promise.reject(new SearchError("network"));
		await expect(plan(BY_NINE, offline)).rejects.toThrow(SearchError);
	});
});

describe("a tight change", () => {
	const metros = ["08:32", "08:42", "08:52", "09:02"].map((departs, index) =>
		journey(
			ride(departs, ["08:44", "08:54", "09:04", "09:14"][index], {
				from: CHATSWOOD,
				line: "M1",
				mode: "metro",
			})
		)
	);
	const trains = [
		changing("07:55", "08:20", "08:32", "08:44"),
		changing("08:05", "08:39", "08:42", "08:54"),
		changing("08:25", "08:49", "08:52", "09:04"),
	];

	it("is looked up, and counts when missing it makes them late", async () => {
		const find = vi.fn(timetable([...trains, ...metros]));
		const planned = await found(BY_NINE, find);
		expect(planned.journey.departs).toBe(at("07:55"));
		const fromChange = find.mock.calls.filter(
			([{ from }]) => from === CHATSWOOD
		);
		expect(fromChange).toHaveLength(1);
	});

	it("is looked up for the train they follow, however late it gets in", async () => {
		const usual = 8 * 60 + 25;
		const planned = await found(on(usual), timetable([...trains, ...metros]));
		expect(planned.journey.arrivesIfChangeMissed).toBe(at("09:14"));
	});

	it("keeps what missing each one means apart", async () => {
		const first = ride("08:03", "08:10", { from: "212110", to: CHATSWOOD });
		const second = ride("08:13", "08:30", { from: CHATSWOOD });
		const twice = journey(
			ride("07:40", "08:00", { to: "212110" }),
			first,
			second
		);
		const later = [
			journey(ride("08:20", "08:55", { from: "212110" })),
			journey(ride("08:23", "08:40", { from: CHATSWOOD })),
		];
		const planned = await found(BY_NINE, timetable([twice, ...later]));
		const { arrivalsIfMissed, arrivesIfChangeMissed } = planned.journey;
		expect(arrivalsIfMissed.get(first)).toBe(at("08:55"));
		expect(arrivalsIfMissed.get(second)).toBe(at("08:40"));
		expect(arrivesIfChangeMissed).toBe(at("08:55"));
	});

	it("is only looked up when it could change what's picked", async () => {
		// Too long before the last in time to be the safe one.
		const early = [
			changing("07:20", "07:45", "07:48", "08:02"),
			changing("07:30", "07:55", "07:58", "08:12"),
		];
		const find = vi.fn(timetable([...early, ...QUARTER_HOURLY.slice(2)]));
		const searches = async (trip: Trip, saved?: object) => {
			find.mockClear();
			await found(trip, find, saved);
			return find.mock.calls.filter(([{ from }]) => from === CHATSWOOD).length;
		};
		expect(await searches(BY_NINE)).toBe(0);
		expect(await searches(BY_NINE, { backup: 45 })).toBe(1);
		expect(await searches(on(7 * 60 + 30))).toBe(1);
	});

	it("only stops a suggestion when it can't be looked up", async () => {
		const timetabled = timetable([...trains, ...metros]);
		const find: typeof timetabled = (search) =>
			search.from === CHATSWOOD
				? Promise.reject(new SearchError("network"))
				: timetabled(search);
		await expect(plan(BY_NINE, find)).rejects.toThrow(SearchError);

		const planned = await found(on(8 * 60 + 5), find);
		expect(planned.pick).toBe("own");
		expect(planned.journey.arrivesIfChangeMissed).toBeNull();
		expect(planned.suggested).toBeUndefined();
		expect(planned.trains).toContain(planned.journey);
		expect(planned.gap).toBe("network");
		expect((await found(on(8 * 60 + 5), timetabled)).gap).toBeUndefined();
	});
});

describe("with a usual train", () => {
	it("follows it, even late, and lists it with the others", async () => {
		const planned = await found(on(8 * 60 + 30));
		expect(planned.pick).toBe("own");
		expect(planned.minutesLate).toBe(10);
		expect(planned.trains).toContain(planned.journey);
	});

	it("tells it from another that leaves in the same minute", async () => {
		const direct = journey(ride("08:00", "08:40"));
		const around = changing("08:00", "08:20", "08:30", "08:45");
		const others = QUARTER_HOURLY.filter(
			({ departs }) => departs !== at("08:00")
		);
		const find = timetable(
			[...others, direct, around].sort((a, b) => a.departs - b.departs)
		);
		const picked = await found({ ...BY_NINE, train: trainOf(around) }, find);
		expect(picked.journey.legs).toBe(around.legs);
		expect(picked.ownIsMissing).toBe(false);
		// Without its way, or when that isn't running, the time is what's known.
		const byTime = await found(on(8 * 60), find);
		expect(byTime.journey.legs).toBe(direct.legs);
		const rides = [{ from: CHATSWOOD, line: "M1" }];
		const train = { departs: 8 * 60, rides };
		const closest = await found({ ...BY_NINE, train }, find);
		expect(closest.journey.legs).toBe(direct.legs);
	});

	it("is listed beside the one the app would pick in the same minute", async () => {
		const around = changing("08:00", "08:20", "08:30", "08:45");
		const find = timetable([around, ...QUARTER_HOURLY]);
		const picked = { ...BY_NINE, train: trainOf(around) };
		const { journey: theirs, suggested, trains } = await found(picked, find);
		assert(suggested);
		expect(theirs.legs).toBe(around.legs);
		expect(trainKey(suggested)).not.toBe(trainKey(theirs));
		const together = trains.filter(({ departs }) => departs === at("08:00"));
		expect(together).toHaveLength(2);
		expect(together).toContain(theirs);
		expect(together).toContain(suggested);
		// Once it's the one they're on, it's only there once.
		const { trains: others } = await found(BY_NINE, find);
		expect(new Set(others.map(trainKey)).size).toBe(others.length);
		expect(new Set(timesOf(others)).size).toBe(others.length);
	});

	it("tells it from one their settings rule out in the same minute", async () => {
		const usual = journey(ride("08:12", "08:52"));
		const intercity = journey(
			ride("08:12", "08:45", { line: "CCN", mode: "intercity" })
		);
		const find = timetable([intercity, usual, ...QUARTER_HOURLY.slice(4)]);
		const trip = on(8 * 60 + 12);
		const planned = await found(trip, find, { intercity: false });
		expect(planned.journey.legs).toBe(usual.legs);
		expect((await found(trip, find)).journey.legs).toBe(intercity.legs);
	});

	it("finds one far from the time they set", async () => {
		const early = [
			journey(ride("05:30", "06:10")),
			journey(ride("05:45", "06:25")),
		];
		const usual = minuteOfDay(at("05:30"));
		const planned = await found(
			on(usual),
			timetable([...early, ...QUARTER_HOURLY])
		);
		expect(planned.journey.departs).toBe(at("05:30"));
		expect(planned.backup?.departs).toBe(at("05:45"));
		expect(timesOf(planned.trains)[0]).toBe("5:30");
	});

	it("warns when it goes past their settings", async () => {
		const intercity = journey(ride("08:05", "08:42", { mode: "intercity" }));
		const planned = await found(
			on(8 * 60 + 5),
			timetable([...QUARTER_HOURLY.slice(0, 4), intercity]),
			{ intercity: false }
		);
		expect(planned.journey.departs).toBe(at("08:05"));
		expect(planned.breaks).toEqual(["intercity"]);
	});

	it("knows what leaves after it, however many trains come before", async () => {
		const often = [15, 20, 25, 30, 35, 40, 45].map((minute) =>
			journey(ride(`08:${minute}`, `09:${minute}`))
		);
		const planned = await found(
			on(8 * 60 + 40, AROUND_EIGHT),
			timetable(often)
		);
		expect(planned.journey.departs).toBe(at("08:40"));
		expect(planned.backup?.departs).toBe(at("08:45"));
	});

	it("is picked from the list without looking anything up again", async () => {
		const find = vi.fn(timetable(QUARTER_HOURLY));
		await found(BY_NINE, find);
		const before = find.mock.calls.map(([search]) => JSON.stringify(search));
		find.mockClear();
		const planned = await found(on(7 * 60 + 45), find);
		expect(planned.pick).toBe("own");
		for (const [search] of find.mock.calls) {
			expect(before).toContain(JSON.stringify(search));
		}
	});

	it("follows it when what leaves after it can't be looked up", async () => {
		const intercity = journey(ride("08:35", "09:05", { mode: "intercity" }));
		const timetabled = timetable([...QUARTER_HOURLY.slice(0, 5), intercity]);
		const usual = 8 * 60 + 35;
		const find: typeof timetabled = (search) =>
			search.at === at("08:35")
				? Promise.reject(new SearchError("network"))
				: timetabled(search);
		const settings = { intercity: false };
		const planned = await found(on(usual), find, settings);
		expect(planned.journey.departs).toBe(at("08:35"));
		expect(planned.backup).toBeUndefined();
		expect(planned.gap).toBe("network");
		// It can't say the train isn't running when it hasn't been able to look.
		const gone = on(5 * 60);
		const failing: typeof timetabled = (search) =>
			search.at === at("05:00")
				? Promise.reject(new SearchError("network"))
				: timetabled(search);
		await expect(plan(gone, failing)).rejects.toThrow(SearchError);
	});

	it("follows it when only the first search works", async () => {
		const timetabled = timetable(QUARTER_HOURLY);
		const find: typeof timetabled = (search) =>
			search.kind === "depart-around"
				? Promise.reject(new SearchError("network"))
				: timetabled(search);
		const planned = await found(on(8 * 60), find);
		expect(planned.journey.departs).toBe(at("08:00"));
		expect(planned.backup?.departs).toBe(at("08:15"));
		expect(planned.suggested).toBeUndefined();
		// The last one found has nothing known after it.
		const last = await found(on(8 * 60 + 15), find);
		expect(last.backup).toBeUndefined();
		expect(last.gap).toBe("network");
		await expect(plan(BY_NINE, find)).rejects.toThrow(SearchError);
	});

	it("doesn't hide a mistake in the app as a search that failed", async () => {
		const timetabled = timetable(QUARTER_HOURLY);
		const find: typeof timetabled = async (search) => {
			if (search.kind === "depart-around") {
				throw new TypeError("Not a function");
			}
			return await timetabled(search);
		};
		await expect(found(on(8 * 60), find)).rejects.toThrow(TypeError);
	});

	it("is looked for by the clock on the night clocks change", async () => {
		const find = vi.fn(timetable([]));
		const trip = on(60 + 30, tripFor("arrive-by", 3 * 60 + 30));
		const run = Date.parse("2027-10-03T03:30:00+11:00");
		await planTrip(trip, run, readSettings(null), find);
		const times = find.mock.calls.map(([search]) => search.at);
		expect(times).toContain(Date.parse("2027-10-03T01:30:00+10:00"));
	});

	it("says so when it doesn't run that day", async () => {
		const planned = await found(on(8 * 60 + 7));
		expect(planned.ownIsMissing).toBe(true);
		expect(planned.pick).toBe("safe");
	});
});

describe("how far it looks", () => {
	const trains = [
		["08:00", "08:40"],
		["08:05", "08:45"],
		["08:10", "08:50"],
		["08:20", "09:10"],
		// Gets there before the one that leaves ahead of it.
		["08:25", "09:00"],
		["08:35", "09:15"],
		["08:45", "09:25"],
	].map(([departs, arrives]) => journey(ride(departs, arrives)));
	/** A search can come back with only a few. */
	const inGroups = (size: number, journeys = trains) =>
		vi.fn<Find>(async (search) => {
			const few = await timetable(journeys)(search);
			return few.slice(0, size);
		});

	it("goes on until it's known which backup gets there first", async () => {
		const theirs = on(8 * 60 + 10, AROUND_EIGHT);
		const listed = await found(theirs, inGroups(4));
		expect(listed.backup?.departs).toBe(at("08:25"));
		const own = await found(theirs, inGroups(2));
		expect(own.journey.departs).toBe(at("08:10"));
		expect(own.backup?.departs).toBe(at("08:25"));
		const soon = trains.filter(({ departs }) => departs >= at("08:10"));
		const suggested = await found(AROUND_EIGHT, inGroups(2, soon));
		expect(suggested.journey.departs).toBe(at("08:10"));
		expect(suggested.backup?.departs).toBe(at("08:25"));
	});

	it("looks past any number of slow ones for a quicker one", async () => {
		const slow = [10, 12, 14, 16, 18, 19].map((minute) =>
			journey(ride(`08:${minute}`, `09:${minute}`))
		);
		const find = timetable([
			journey(ride("08:00", "08:40")),
			...slow,
			journey(ride("08:20", "08:59")),
		]);
		const around = await found(AROUND_EIGHT, find);
		expect(around.backup?.departs).toBe(at("08:20"));
		const own = await found(on(8 * 60 + 10, AROUND_EIGHT), find);
		expect(own.backup?.departs).toBe(at("08:20"));
		// How quick one can be is known from the ones in time.
		const by = tripFor("arrive-by", 8 * 60 + 50);
		const settings = readSettings(null);
		const planned = await planTrip(by, at("08:50"), settings, find);
		assert(planned.pick !== "none");
		expect(planned.journey.departs).toBe(at("08:00"));
		expect(planned.backup?.departs).toBe(at("08:20"));
	});

	it("stops there, as each search keeps the rider waiting", async () => {
		// Even one as quick as these couldn't beat the 8:05.
		const suggested = inGroups(2);
		await found(AROUND_EIGHT, suggested);
		expect(suggested).toHaveBeenCalledTimes(1);
		const listed = vi.fn(timetable(trains));
		await found(on(8 * 60 + 5, AROUND_EIGHT), listed);
		expect(listed).toHaveBeenCalledTimes(1);
		const missing = inGroups(2);
		await found(on(8 * 60 + 7, AROUND_EIGHT), missing);
		expect(missing).toHaveBeenCalledTimes(2);
	});

	it("gives up when the settings rule out one after another", async () => {
		const intercity = Array.from({ length: 50 }, (_, index) =>
			journey(
				ride(`08:${String(index).padStart(2, "0")}`, "09:30", {
					mode: "intercity",
				})
			)
		);
		const find = vi.fn(timetable(intercity));
		const planned = await plan(AROUND_EIGHT, find, { intercity: false });
		expect(planned).toEqual({ pick: "none", ruledOut: true });
		expect(find).toHaveBeenCalledTimes(4);
	});
});

describe("once it's added", () => {
	const NOW = at("07:00");

	it("keeps the train they saw for a single day, whatever changes later", async () => {
		const saved = tripToSave(BY_NINE, await found(BY_NINE), NOW);
		const planned = await found(saved, undefined, { backup: 0 });
		expect(planned.journey.departs).toBe(at("08:00"));
		// Without one, the same settings give another train.
		const fresh = await found(BY_NINE, undefined, { backup: 0 });
		expect(fresh.journey.departs).toBe(at("08:15"));
	});

	it("doesn't keep one that left while they were looking", async () => {
		const planned = await found(BY_NINE);
		expect(tripToSave(BY_NINE, planned, at("08:00:30")).train).toBeDefined();
		expect(tripToSave(BY_NINE, planned, at("08:01"))).toBe(BY_NINE);
	});

	it("keeps the one they saw in place of one that isn't running", async () => {
		const gone = on(8 * 60 + 7);
		expect(tripToSave(gone, await found(gone), NOW).train?.departs).toBe(
			8 * 60
		);
	});

	it("doesn't take the app's pick for theirs when the day changes", async () => {
		const saved = tripToSave(BY_NINE, await found(BY_NINE), NOW);
		const weekly: Trip["when"] = { days: [1, 2], goal: BY_NINE.when.goal };
		expect(withWhen(saved, weekly).train).toBeUndefined();
		// Adding it again doesn't make it theirs.
		const again = tripToSave(saved, await found(saved), NOW);
		expect(withWhen(again, weekly).train).toBeUndefined();
		const picked = on(8 * 60 + 15);
		const theirs = tripToSave(picked, await found(picked), NOW);
		expect(withWhen(theirs, weekly).train).toBe(picked.train);
	});

	it("only keeps one they picked for every week", async () => {
		const weekly: Trip = {
			...BY_NINE,
			when: { days: [1, 2, 3, 4, 5], goal: BY_NINE.when.goal },
		};
		expect(tripToSave(weekly, await found(weekly), NOW).train).toBeUndefined();
		const picked = on(8 * 60 + 15, weekly);
		expect(tripToSave(picked, await found(picked), NOW).train).toBe(
			picked.train
		);
	});

	it("has none to keep while trains are still loading", () => {
		expect(tripToSave(BY_NINE, undefined, NOW)).toBe(BY_NINE);
	});
});
