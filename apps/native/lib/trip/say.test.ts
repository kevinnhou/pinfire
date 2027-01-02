import type { Trip } from "@pinfire/trips/trip";
import { expect, it } from "vitest";

import { planSettings, readSettings } from "../settings";
import { planIn } from "./answer";
import {
	at,
	HORNSBY,
	journey,
	MARTIN_PLACE,
	ride,
	timetable,
} from "./fixtures";
import { leaveFor } from "./leave";
import { planTrip } from "./plan";
import { say } from "./say";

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
	find = TRAINS
) => {
	const now = at(time);
	const all = readSettings(null);
	const settings = planSettings(all);
	const plan = await planTrip(TRIP, run, settings, find);
	const shown = { at: at("07:41"), plan, run, settings, trip: TRIP };
	const found = planIn(shown);
	const train = found && {
		leave: leaveFor(found, all, now, estimate),
		plan: found,
	};
	const { headline, words } = say({ failure, now, run, shown, train });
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
		"It was due there at 8:40.",
	]);
});

it("says how long it allows when it can't tell", async () => {
	const [headline, words] = await saidAt("06:00");
	expect(headline).toBe("Leave by 7:48");
	expect(words).toContain("Allows 10 min to get to Hornsby.");
});

it("keeps the answer beside a failure to check it again", async () => {
	const [headline, words] = await saidAt("07:30", {
		estimate: 15,
		failure: "network",
	});
	expect(headline).toBe("Leave by 7:43");
	expect(words.endsWith(" Last checked at 7:41.")).toBe(true);
});

it("says what's wrong when there's no answer", async () => {
	const now = at("07:30");
	expect(say({ now, run: undefined }).headline).toBe("Too late for that");
	expect(say({ now, run }).headline).toBe("Finding trains");
	const failed = (failure: "network" | "timetable") =>
		say({ failure, now, run }).words[0].text;
	expect(failed("network")).toContain("network");
	expect(failed("timetable")).toContain("timetable");
	expect(await saidAt("07:30", {}, timetable([]))).toEqual([
		"No trains then",
		"Try another time or day.",
	]);
});
