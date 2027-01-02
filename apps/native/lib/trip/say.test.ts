import type { Trip } from "@pinfire/trips/trip";
import { expect, it } from "vitest";

import { planSettings, readSettings } from "../settings";
import { planIn } from "./answer";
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
import { leaveFor } from "./leave";
import { planTrip } from "./plan";
import { say } from "./say";
import type { Failure } from "./search";
import { SearchError } from "./search";

const TRIP: Trip = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 540 } },
};
const TRAINS = timetable([
	journey(ride("08:00", "08:40")),
	journey(ride("08:15", "08:55")),
]);
const run = at("09:00");

/** What a rider walking to the station reads at some time. */
const saidAt = async (
	time: string,
	{ estimate, failure }: { estimate?: number; failure?: "network" } = {},
	find = TRAINS,
	trip = TRIP
) => {
	const now = at(time);
	const all = readSettings(null);
	const settings = planSettings(all);
	const plan = await planTrip(trip, run, settings, find);
	const shown = { at: at("07:41"), plan, run, settings, trip };
	const found = planIn(shown);
	const toCatch = found && {
		leave: leaveFor(found, all, now, estimate),
		plan: found,
	};
	const { canRetry, headline, words } = say({
		failure,
		gap: found?.gap,
		now,
		run,
		shown,
		toCatch,
	});
	expect(canRetry).toBe(failure !== undefined || found?.gap !== undefined);
	const text = words.map((part) => part.text).join("");
	return [headline, text.replaceAll("\u00A0", " ")];
};

it("says when to leave, then that it's time, then that the train has left", async () => {
	const near = { estimate: 15 };
	const train = "For the 8:00 from platform 3. Arriving at 8:40, 20 min early.";
	expect(await saidAt("07:30", near)).toEqual(["Leave by 7:43", train]);
	expect(await saidAt("07:43", near)).toEqual(["Leave now", train]);
	expect(await saidAt("08:00", near)).toEqual(["Leave now", train]);
	expect(await saidAt("08:01")).toEqual([
		"The 8:00 has left",
		"Arriving at 8:40, 20 min early.",
	]);
	expect(await saidAt("08:40")).toEqual([
		"The 8:00 has left",
		"It was due at Martin Place at 8:40.",
	]);
});

it("warns about a tight change until it's behind them", async () => {
	const missed = journey(
		ride("08:32", "08:44", { from: CHATSWOOD, line: "M1", mode: "metro" })
	);
	const find = timetable([
		changing("08:00", "08:20", "08:22", "08:34"),
		missed,
	]);
	const change =
		"Only 2 min to change at Chatswood. If you miss it, the next one gets you there at 8:44.";
	expect((await saidAt("07:30", { estimate: 15 }, find))[1]).toBe(
		`For the 8:00 from platform 3. Arriving at 8:34, 26 min early. ${change}`
	);
	expect((await saidAt("08:22", {}, find))[1]).toContain(change);
	expect((await saidAt("08:23", {}, find))[1]).not.toContain("change");
});

it("says how long it allows when where they are should count but can't", async () => {
	const [headline, words] = await saidAt("07:30");
	expect(headline).toBe("Leave by 7:48");
	expect(words).toContain("Allows 10 min to get to Hornsby.");
	const [, wellBefore] = await saidAt("06:00");
	expect(wellBefore).not.toContain("Allows");
});

it("keeps the answer beside a failure to check it again", async () => {
	const [headline, words] = await saidAt("07:30", {
		estimate: 15,
		failure: "network",
	});
	expect(headline).toBe("Leave by 7:43");
	const since = " Last checked at 7:41. Check your network, then try again.";
	expect(words.endsWith(since)).toBe(true);
});

it("says when it only knows part of it", async () => {
	const train = { departs: 8 * 60, rides: [] };
	const find: typeof TRAINS = (search) =>
		search.kind === "depart-around"
			? Promise.reject(new SearchError("slow"))
			: TRAINS(search);
	const [headline, words] = await saidAt("07:30", { estimate: 15 }, find, {
		...TRIP,
		train,
	});
	expect(headline).toBe("Leave by 7:43");
	expect(words).toBe(
		"For the 8:00 from platform 3. Arriving at 8:40, 20 min early. Some trains didn't load. It's taking too long. Try again in a moment."
	);
});

it("says what's wrong when there's no answer", async () => {
	const now = at("07:30");
	expect(say({ now, run: undefined }).headline).toBe("Too late for that");
	expect(say({ now, run }).headline).toBe("Finding trains");
	const failed = (failure: Failure) => say({ failure, now, run }).words[0].text;
	expect(failed("network")).toContain("network");
	expect(failed("slow")).toContain("too long");
	expect(failed("timetable")).toContain("timetable");
	expect(await saidAt("07:30", {}, timetable([]))).toEqual([
		"No trains then",
		"Try another time or day.",
	]);
});
