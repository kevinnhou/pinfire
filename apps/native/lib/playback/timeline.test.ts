import { assert, describe, expect, it } from "vitest";

import { at, MORNINGS, WALK_AT_START, WALK_TO_CHANGE } from "./fixtures";
import { metresAt, timeAt, timelineOf } from "./timeline";
import type { TracedMorning } from "./traced";

const everyFrame = (end: number) =>
	Array.from({ length: Math.ceil(end * 60) }, (_, i) => i / 60);

describe.each(Object.entries(MORNINGS))("%s", (_, morning: TracedMorning) => {
	const { clock, end, phases, trains } = timelineOf(morning);

	it("only moves forwards", () => {
		const times = everyFrame(end).map((t) => timeAt(clock, t));
		expect(times).toEqual([...times].sort((a, b) => a - b));
		for (const train of trains) {
			const metres = everyFrame(end).flatMap((t) => metresAt(train, t) ?? []);
			expect(metres).toEqual([...metres].sort((a, b) => a - b));
		}
	});

	it("stops at every stop, at the right time", () => {
		for (const { halts, isMissed, ride } of trains) {
			if (isMissed) {
				continue;
			}
			expect(halts).toHaveLength(ride.stops.length);
			for (const [i, { to }] of halts.slice(0, -1).entries()) {
				expect(timeAt(clock, to)).toBeCloseTo(ride.stops[i].departs, 0);
			}
		}
	});

	it("runs each phase straight after the last", () => {
		for (const [i, { from }] of phases.slice(1).entries()) {
			expect(from).toBe(phases[i].to);
		}
		expect(phases.at(-1)?.to).toBe(end);
	});

	it("clears a station before the next train pulls in", () => {
		const inOrder = trains.toSorted((a, b) => a.leaves - b.leaves);
		for (const [i, next] of inOrder.slice(1).entries()) {
			expect(next.halts[0].from).toBeGreaterThan(inOrder[i].leaves);
		}
	});
});

it("can start on foot", () => {
	expect(timelineOf(WALK_AT_START).phases.map(({ kind }) => kind)).toEqual([
		"to-station",
		"walk",
		"wait",
		"ride",
		"arrived",
	]);
});

it("uses the time before a connecting walk to reach the next train sooner", () => {
	const { clock, phases } = timelineOf(WALK_TO_CHANGE);
	const walk = phases.find(({ kind }) => kind === "walk");
	assert.isDefined(walk);
	expect(timeAt(clock, walk.to)).toBe(at("08:54:42"));
});
