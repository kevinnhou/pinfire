import type { Trip } from "@pinfire/trips/trip";
import { expect, it } from "vitest";

import { planSettings, readSettings } from "../settings";
import type { Found, Outcome, Request } from "./answer";
import { answerTo } from "./answer";
import {
	at,
	CHATSWOOD,
	HORNSBY,
	journey,
	MARTIN_PLACE,
	ride,
	timetable,
} from "./fixtures";
import { planTrip } from "./plan";
import { SearchError } from "./search";

const TRIP: Trip = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 540 } },
};
const NINE: Request = {
	attempt: 0,
	earliest: at("07:41"),
	run: at("09:00"),
	settings: planSettings(readSettings(null)),
	trip: TRIP,
};
const NOW = at("07:45");
const foundFor = (
	{ run, settings, trip }: Request,
	plan: Found["plan"] = { pick: "none", ruledOut: false }
): Found => ({ at: at("07:41"), plan, run, settings, trip });
const done = (request: Request): Outcome => ({
	found: foundFor(request),
	request,
});

it("has nothing to say without a question", () => {
	expect(answerTo(null, null, NOW)).toEqual({ isSearching: false });
	expect(answerTo(null, done(NINE), NOW)).toEqual({ isSearching: false });
	expect(answerTo(NINE, null, NOW)).toEqual({ isSearching: true });
});

it("is current for the same trip, run and settings", () => {
	const last = done(NINE);
	expect(answerTo(NINE, last, NOW)).toMatchObject({
		current: last.found,
		isSearching: false,
		shown: last.found,
	});
	// Checked again a minute later.
	expect(answerTo({ ...NINE, earliest: NOW }, last, NOW)).toMatchObject({
		current: last.found,
		isSearching: true,
	});
});

it("only shows the last one while the next is found", () => {
	const last = done(NINE);
	const evening = { ...TRIP, when: { ...TRIP.when } };
	const train = { departs: 480, rides: [] };
	for (const next of [
		{ ...NINE, run: at("18:00"), trip: evening },
		{ ...NINE, trip: { ...TRIP, train } },
		{ ...NINE, settings: { ...NINE.settings, backup: 0 } },
	]) {
		const answer = answerTo(next, last, NOW);
		expect(answer).toMatchObject({ isSearching: true, shown: last.found });
		expect(answer.current).toBeUndefined();
	}
	const elsewhere = { ...NINE, trip: { ...TRIP, to: CHATSWOOD } };
	expect(answerTo(elsewhere, last, NOW).shown).toBeUndefined();
});

it("doesn't show a train that has left while the next day's is found", async () => {
	const find = timetable([journey(ride("08:00", "08:40"))]);
	const plan = await planTrip(TRIP, NINE.run, NINE.settings, find);
	const last = { found: foundFor(NINE, plan), request: NINE };
	const tomorrow = { ...NINE, run: NINE.run + 86_400_000 };
	expect(answerTo(tomorrow, last, at("08:00")).shown).toBe(last.found);
	expect(answerTo(tomorrow, last, at("08:01"))).toEqual({
		isSearching: true,
	});
	// It's still the answer for the day it's for.
	expect(answerTo(NINE, last, at("08:01")).shown).toBe(last.found);
});

it("keeps a good answer when checking it again fails", () => {
	const found = foundFor(NINE);
	const last: Outcome = { failure: "network", found, request: NINE };
	expect(answerTo(NINE, last, NOW)).toEqual({
		current: found,
		failure: "network",
		isSearching: false,
		shown: found,
	});
});

it("only forgets what went wrong once the rider asks again", () => {
	const last: Outcome = { failure: "network", request: NINE };
	const failureOf = (request: Request) => answerTo(request, last, NOW).failure;
	// The app checks a trip that isn't saved yet every minute.
	expect(failureOf({ ...NINE, earliest: NOW })).toBe("network");
	expect(failureOf({ ...NINE, attempt: 1 })).toBeUndefined();
	expect(failureOf({ ...NINE, run: at("18:00") })).toBeUndefined();
});

it("says what's missing until the rider asks again", async () => {
	const timetabled = timetable([journey(ride("08:00", "08:40"))]);
	const find: typeof timetabled = (search) =>
		search.kind === "depart-around"
			? Promise.reject(new SearchError("slow"))
			: timetabled(search);
	const trip = { ...TRIP, train: { departs: 480, rides: [] } };
	const request = { ...NINE, trip };
	const plan = await planTrip(trip, NINE.run, NINE.settings, find);
	const last: Outcome = { found: foundFor(request, plan), request };
	expect(answerTo(request, last, NOW).gap).toBe("slow");
	expect(answerTo({ ...request, earliest: NOW }, last, NOW).gap).toBe("slow");
	expect(answerTo({ ...request, attempt: 1 }, last, NOW)).toMatchObject({
		current: last.found,
		gap: undefined,
	});
	expect(answerTo(NINE, last, NOW).gap).toBeUndefined();
});

it("doesn't pass off the last answer as one that failed", () => {
	const request = { ...NINE, run: at("18:00") };
	const last: Outcome = {
		failure: "timetable",
		found: foundFor(NINE),
		request,
	};
	expect(answerTo(request, last, NOW)).toEqual({
		failure: "timetable",
		isSearching: false,
	});
	// Nor each time the app checks again by itself.
	expect(answerTo({ ...request, earliest: NOW }, last, NOW)).toEqual({
		failure: "timetable",
		isSearching: true,
	});
});
