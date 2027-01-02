import type { Trip } from "@pinfire/trips/trip";
import { expect, it } from "vitest";

import { planSettings, readSettings } from "../settings";
import type { Outcome, Question } from "./answer";
import { answerTo } from "./answer";
import { at, CHATSWOOD, HORNSBY, MARTIN_PLACE } from "./fixtures";

const TRIP: Trip = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 540 } },
};
const NINE: Question = {
	run: at("09:00"),
	settings: planSettings(readSettings(null)),
	trip: TRIP,
};
const foundFor = (question: Question) => ({
	...question,
	at: at("07:41"),
	plan: { pick: "none", ruledOut: false } as const,
});
const done = (question: Question): Outcome => ({
	found: foundFor(question),
	question,
});

it("has nothing to say without a question", () => {
	expect(answerTo(null, null)).toEqual({ isSearching: false });
	expect(answerTo(null, done(NINE))).toEqual({ isSearching: false });
	expect(answerTo(NINE, null)).toEqual({ isSearching: true });
});

it("is current for the same trip, run and settings", () => {
	const last = done(NINE);
	expect(answerTo(NINE, last)).toMatchObject({
		current: last.found,
		isSearching: false,
		shown: last.found,
	});
	// Asked again, such as a minute later.
	expect(answerTo({ ...NINE }, last)).toMatchObject({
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
		const answer = answerTo(next, last);
		expect(answer).toMatchObject({ isSearching: true, shown: last.found });
		expect(answer.current).toBeUndefined();
	}
	const elsewhere = { ...NINE, trip: { ...TRIP, to: CHATSWOOD } };
	expect(answerTo(elsewhere, last).shown).toBeUndefined();
});

it("keeps a good answer when checking it again fails", () => {
	const question = { ...NINE };
	const found = foundFor(NINE);
	const last: Outcome = { failure: "network", found, question };
	expect(answerTo(question, last)).toEqual({
		current: found,
		failure: "network",
		isSearching: false,
		shown: found,
	});
	// Trying again is quiet.
	expect(answerTo({ ...NINE }, last).failure).toBeUndefined();
});

it("doesn't pass off the last answer as one that failed", () => {
	const question = { ...NINE, run: at("18:00") };
	const last: Outcome = {
		failure: "timetable",
		found: foundFor(NINE),
		question,
	};
	expect(answerTo(question, last)).toEqual({
		failure: "timetable",
		isSearching: false,
		shown: undefined,
	});
});
