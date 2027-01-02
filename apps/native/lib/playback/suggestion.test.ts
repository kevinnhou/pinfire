import { arrivalIfChangeMissed, isWithin } from "@pinfire/trips/limits";
import { followUsual, suggest } from "@pinfire/trips/suggest";
import { assert, expect, it } from "vitest";

import { lastOf } from "../last-of";
import { readSettings } from "../settings";
import { at, MISSED_TRAIN, TIGHT_CHANGE } from "./fixtures";
import { headlinesOf } from "./headlines";
import { timelineOf } from "./timeline";
import type { TracedMorning } from "./traced";

const journey = (morning: TracedMorning) => ({
	arrives: lastOf(morning.legs).arrives,
	arrivesIfChangeMissed: arrivalIfChangeMissed(morning.legs, (ride) => {
		if (ride.from !== "200060" || ride.departs !== at("08:30:00")) {
			throw new Error("Unknown change");
		}
		return at("08:34:00");
	}),
	departs: morning.legs[0].departs,
	legs: morning.legs,
	morning,
});

it("uses the saved change time when picking a train to play", () => {
	// Pendle Hill to Town Hall. The first train gets in at 8:27, for an 8:30.
	const first = journey(TIGHT_CHANGE);
	const next = journey(MISSED_TRAIN);
	const pick = (saved: string | null) => {
		const settings = readSettings(saved);
		const choices = [first, next].filter(({ legs }) =>
			isWithin(legs, settings)
		);
		const found = suggest(choices, "arrive-by", at("09:00:00"), settings);
		assert(!(found && "unchecked" in found));
		return found;
	};

	const standard = pick(null);
	assert.isDefined(standard);
	expect(standard.journey).toBe(first);
	expect(standard.backup).toBe(next);
	const stricter = pick('{"shortestChange":4}');
	expect(stricter?.journey).toBe(next);
	expect(stricter?.backup).toBeUndefined();

	const picked = standard.journey.morning;
	const ending = lastOf(headlinesOf(picked, timelineOf(picked)));
	expect(ending.title).toBe("In at 8:32");
	expect(ending.body).toContain("to change at Central.");
});

it("follows the usual train past the saved change time, with a warning", () => {
	const usual = journey(TIGHT_CHANGE);
	const settings = readSettings('{"shortestChange":4}');
	const choices = [usual, journey(MISSED_TRAIN)].filter(({ legs }) =>
		isWithin(legs, settings)
	);
	expect(choices).not.toContain(usual);
	expect(
		followUsual(usual, choices, "arrive-by", at("09:00:00"), settings)
	).toMatchObject({
		backup: choices[0],
		breaks: ["shortestChange"],
		journey: usual,
		lateIfChangeMissed: 0,
		minutesLate: 0,
	});
});
