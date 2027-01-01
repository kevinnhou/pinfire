import { isWithin } from "@pinfire/trips/limits";
import { suggest } from "@pinfire/trips/suggest";
import { assert, expect, it } from "vitest";

import { lastOf } from "../last-of";
import { readSettings } from "../settings";
import { at, MISSED_TRAIN, TIGHT_CHANGE } from "./fixtures";
import { headlinesOf } from "./headlines";
import { timelineOf } from "./timeline";
import type { TracedMorning } from "./traced";

const journey = (morning: TracedMorning, arrivesIfChangeMissed?: number) => ({
	arrives: lastOf(morning.legs).arrives,
	arrivesIfChangeMissed,
	departs: morning.legs[0].departs,
	morning,
});

it("uses the saved change time when picking a train to play", () => {
	// Pendle Hill to Town Hall. The first train leaves 2 min 18 s to change.
	const first = journey(TIGHT_CHANGE, at("08:34:00"));
	const next = journey(MISSED_TRAIN);
	const pick = (saved: string | null) => {
		const settings = readSettings(saved);
		const choices = [first, next].filter(({ morning }) =>
			isWithin(morning.legs, settings)
		);
		return suggest(choices, "arrive-by", at("09:00:00"), settings);
	};

	const standard = pick(null);
	assert.isDefined(standard);
	expect(standard.journey).toBe(first);
	expect(standard.backup).toBe(next);
	const stricter = pick('{"shortestChange":3}');
	expect(stricter?.journey).toBe(next);
	expect(stricter?.backup).toBeUndefined();

	const picked = standard.journey.morning;
	const ending = lastOf(headlinesOf(picked, timelineOf(picked)));
	expect(ending.title).toBe("In at 8:32");
	expect(ending.body).toContain("to change at Central.");
});
