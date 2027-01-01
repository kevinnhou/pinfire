import { expect, it } from "vitest";

import { at, MISSED_TRAIN, WALK_AT_END } from "./fixtures";
import { trace } from "./traced";

/** A station the app doesn't have. */
const NEWCASTLE = "230010";

it("finds the track for every train, with the one they miss", () => {
	const found = trace(MISSED_TRAIN);

	expect(found?.missedInView?.route.stops).toHaveLength(
		MISSED_TRAIN.missed?.stops.length ?? 0
	);
	expect(found?.legs).toHaveLength(MISSED_TRAIN.legs.length);
});

it("leaves out a missed train that went before they set off", () => {
	const found = trace({
		...MISSED_TRAIN,
		leaves: at("07:55:00"),
		reaches: at("08:05:00"),
	});

	expect(found).toBeDefined();
	expect(found?.missedInView).toBeUndefined();
	// It's still why they're on a later one.
	expect(found?.missed).toBeDefined();
});

it("gives up on a station it doesn't know, wherever it is", () => {
	const [metro, walk] = WALK_AT_END.legs;
	if (metro.mode === "walk") {
		throw new Error("It starts with a train");
	}
	const [first, second, ...others] = metro.stops;
	const through = {
		...metro,
		stops: [first, { ...second, station: NEWCASTLE }, ...others],
	};

	expect(trace({ ...WALK_AT_END, legs: [through, walk] })).toBeUndefined();
	expect(trace({ ...WALK_AT_END, missed: through })).toBeUndefined();
	expect(
		trace({ ...WALK_AT_END, legs: [metro, { ...walk, to: NEWCASTLE }] })
	).toBeUndefined();
});
