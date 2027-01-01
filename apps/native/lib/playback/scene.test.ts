import { describe, expect, it } from "vitest";

import {
	INTERCITY,
	LONG_RIDE,
	MISSED_TRAIN,
	TIGHT_CHANGE,
	WALK_AT_END,
	WALK_AT_START,
} from "./fixtures";
import { NAMES_ZOOM } from "./map-track";
import { playbackOf } from "./playback";
import { sceneAt } from "./scene";
import type { TracedMorning } from "./traced";

const ALL = {
	INTERCITY,
	LONG_RIDE,
	MISSED_TRAIN,
	TIGHT_CHANGE,
	WALK_AT_END,
	WALK_AT_START,
};
/** An iPhone 17. */
const FRAME = { bottom: 778, height: 874, panel: 262, top: 212, width: 402 };
const STEP = 1 / 60;

const scenesOf = (morning: TracedMorning, isStill = false) => {
	const playback = playbackOf(morning, FRAME, isStill);
	const count = Math.floor(playback.timeline.end / STEP);
	return {
		playback,
		scenes: Array.from({ length: count }, (_, i) =>
			sceneAt(playback, FRAME, i * STEP)
		),
	};
};

describe.each(Object.entries(ALL))("%s", (_, morning: TracedMorning) => {
	const { playback, scenes } = scenesOf(morning);

	it("never makes the rider jump", () => {
		for (const [i, { rider }] of scenes.slice(1).entries()) {
			const before = scenes[i].rider;
			const moved = Math.hypot(rider.x - before.x, rider.y - before.y);
			expect(moved, `at ${i * STEP}`).toBeLessThan(25);
		}
	});

	it("keeps the rider in view from the station on", () => {
		for (const { rider, seconds } of scenes) {
			if (seconds > playback.timeline.reaches) {
				expect(rider.x).toBeGreaterThan(0);
				expect(rider.x).toBeLessThan(FRAME.width);
				expect(rider.y).toBeGreaterThan(FRAME.top);
				expect(rider.y).toBeLessThan(FRAME.bottom);
			}
		}
	});

	it("shows each train's time while it stands where they wait", () => {
		for (const [
			i,
			{
				halts: [halt],
			},
		] of playback.timeline.trains.entries()) {
			const { tag } = sceneAt(playback, FRAME, (halt.from + halt.to) / 2)
				.trains[i];
			expect(tag.opacity, `train ${i}`).toBeGreaterThan(0.9);
		}
	});

	it("never makes a train's time jump", () => {
		for (const [i, { trains }] of scenes.slice(1).entries()) {
			for (const [n, { tag }] of trains.entries()) {
				const before = scenes[i].trains[n].tag;
				if (tag.opacity > 0.05 && before.opacity > 0.05) {
					const moved = Math.hypot(tag.x - before.x, tag.y - before.y);
					expect(moved, `at ${i * STEP}`).toBeLessThan(25);
				}
			}
		}
	});

	it("hides a train's time before it gets behind the words", () => {
		// Two lines of title and one below, and half the height of a time.
		const clear = FRAME.top + 21 + 14;
		for (const { tag } of scenes.flatMap(({ trains }) => trains)) {
			if (tag.y < clear) {
				expect(tag.opacity).toBeLessThan(0.25);
			}
		}
	});

	it("ends on the whole trip, clear of the panel", () => {
		const { map } = sceneAt(playback, FRAME, playback.timeline.end);
		for (const { at, name } of playback.labels) {
			expect(at[0] * map.scale + map.x, name).toBeGreaterThan(0);
			expect(at[0] * map.scale + map.x, name).toBeLessThan(FRAME.width);
			expect(at[1] * map.scale + map.y, name).toBeGreaterThan(FRAME.top);
			expect(at[1] * map.scale + map.y, name).toBeLessThan(
				FRAME.bottom - FRAME.panel
			);
		}
	});
});

it("holds the map still with Reduce Motion", () => {
	const { scenes } = scenesOf(MISSED_TRAIN, true);
	expect(new Set(scenes.map(({ zoom }) => zoom)).size).toBe(1);
	expect(new Set(scenes.map(({ middle }) => middle.join())).size).toBe(1);
});

it("stays far enough out for the map to name the stations of a short trip", () => {
	const [, short] = TIGHT_CHANGE.legs;
	const { scenes } = scenesOf({ ...TIGHT_CHANGE, legs: [short] }, true);
	expect(scenes[0].zoom).toBeLessThan(NAMES_ZOOM);
});
