import { isWithin } from "@pinfire/trips/limits";
import { expect, it } from "vitest";

import { readSettings } from "../settings";
import {
	at,
	INTERCITY,
	MISSED_TRAIN,
	TIGHT_CHANGE,
	WALK_AT_END,
	WALK_TO_CHANGE,
} from "./fixtures";
import { headlinesOf } from "./headlines";
import { timelineOf } from "./timeline";
import type { TracedMorning } from "./traced";

const words = (morning: TracedMorning) =>
	headlinesOf(morning, timelineOf(morning)).map(
		// Counts are held together by a space that never wraps.
		({ body, title }) => `${title} / ${body.replaceAll("\u00A0", " ")}`
	);

it("tells the morning as it goes", () => {
	expect(words(TIGHT_CHANGE)).toEqual([
		"Leave at 7:37 / 10 min to walk, 2 min to spare",
		"Walking to Pendle Hill / There at 7:47",
		"Waiting for the 7:49 / Platform 1, 2 min to wait",
		"On the 7:49 / 38 min, arriving at 8:27",
		"Changing at Central / Platform 16, next one in 3 min",
		"On the 8:30 / 2 min, arriving at 8:32",
		"Arriving at 8:32 / On the 7:49, 28 min early. Only 3 min to change at Central.",
	]);
});

it.each([
	["drive", "Driving to Pendle Hill", "10 min to drive, 2 min to spare"],
	["set", "Heading to Pendle Hill", "10 min to get there, 2 min to spare"],
] as const)("only says they walk if they do: %s", (travel, going, toGo) => {
	const [leaving, onTheWay] = words({ ...TIGHT_CHANGE, travel });
	expect(leaving).toBe(`Leave at 7:37 / ${toGo}`);
	expect(onTheWay).toBe(`${going} / There at 7:47`);
});

it("cuts in when the train leaves without them, then carries on", () => {
	const all = words(MISSED_TRAIN);
	expect(all.slice(0, 5)).toEqual([
		"Leave at 7:40 / 3 min later than you should",
		"Walking to Pendle Hill / You left 3 min late",
		"The 7:49 leaves without you / You're 1 min behind it",
		"Waiting for the 8:06 / Platform 1, 16 min to wait",
		"On the 8:06 / 5 min, arriving at 8:11",
	]);
	expect(all.at(-1)).toBe(
		"You miss the 7:49 / The 8:06 gets you there at 8:57, 3 min early."
	);
});

it("says so when they're late and still make it", () => {
	const late = {
		...WALK_AT_END,
		minutesLate: 2,
		reaches: WALK_AT_END.legs[0].departs,
	};
	expect(words(late)).toContain(
		"Waiting for the 8:38 / Platform 2, just in time"
	);
	expect(words(late).at(-1)).toBe(
		"Arriving at 8:54 / You leave 2 min late and still make the 8:38. 6 min early."
	);
});

it.each([
	["08:33:00", "1 min early"],
	["08:32:36", "right on time"],
	["08:32:35", "less than a minute late"],
	["08:31:40", "1 min late"],
] as const)("is exact about being in by %s: %s", (arriveBy, standing) => {
	expect(words({ ...TIGHT_CHANGE, arriveBy: at(arriveBy) }).at(-1)).toContain(
		`On the 7:49, ${standing}.`
	);
});

it.each([
	["08:31:00", "Only 4 min to change at Central."],
	["08:31:59", "Only 4 min to change at Central."],
	["08:32:00", undefined],
] as const)(
	"mentions a change under 5 min: leaving at %s",
	(departs, mention) => {
		const [first, second] = TIGHT_CHANGE.legs;
		const ending = words({
			...TIGHT_CHANGE,
			legs: [first, { ...second, departs: at(departs) }],
		}).at(-1);
		expect(ending?.includes("to change at")).toBe(mention !== undefined);
		expect(ending).toContain(mention ?? "");
	}
);

it("mentions a tight change however the rest of the morning goes", () => {
	const mention = "Only 3 min to change at Central.";
	expect(words({ ...TIGHT_CHANGE, minutesLate: 1 }).at(-1)).toBe(
		`Arriving at 8:32 / You leave 1 min late and still make the 7:49. 28 min early. ${mention}`
	);
	expect(
		words({ ...TIGHT_CHANGE, missed: MISSED_TRAIN.missed }).at(-1)
	).toContain(mention);
});

it("covers a walk at the end", () => {
	expect(words(WALK_AT_END)).toContain("A short walk / Arriving at 8:54");
});

it("doesn't judge a trip with no time to be there by", () => {
	expect(words(INTERCITY).at(-1)).toBe("Arriving at 9:17 / On the 8:39.");
});

it("counts a connecting walk from the time the rider gets off", () => {
	const { legs } = WALK_TO_CHANGE;
	const limits = readSettings('{"shortestChange":5}');
	expect(isWithin(legs, limits)).toBe(true);
	expect(isWithin(legs, { ...limits, shortestChange: 6 })).toBe(false);

	const all = words(WALK_TO_CHANGE);
	expect(all).toContain("Waiting for the 8:59 / Platform 2, 5 min to wait");
	expect(all.at(-1)).not.toContain("to change at");
});

it("names the boarding station and spare time after a tight walk", () => {
	const [metro, walk, train] = WALK_TO_CHANGE.legs;
	const earlier = { ...train, departs: at("08:58:42") };
	const ending = words({ ...WALK_TO_CHANGE, legs: [metro, walk, earlier] }).at(
		-1
	);
	expect(ending).toContain("Only 4 min to change at Town Hall.");
});
