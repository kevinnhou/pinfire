import { assert, expect, it } from "vitest";

import { clockTime } from "../clock";
import { TIGHT_CHANGE } from "../playback/fixtures";
import type { Spot } from "../playback/map-space";
import { stationName } from "../playback/stations";
import { traceLegs } from "../playback/traced";
import { at } from "./fixtures";
import type { RouteLabel } from "./labels";
import { placeLabels, routeLabels, routeSpots, stationSpot } from "./labels";
import type { Window } from "./map-view";
import { cornersOf } from "./map-view";

const WYNYARD = "200080";
const AS_IS = { scale: 1, x: 0, y: 0 };
const SCREEN: Window = { bottom: 600, top: 300, width: 400 };

const label = (spot: Spot, ...lines: string[]): RouteLabel => ({
	at: spot,
	lines,
	time: "8:04",
});
const line = (from: Spot, to: Spot): Spot[] =>
	Array.from({ length: 50 }, (_, i) => [
		from[0] + ((to[0] - from[0]) * i) / 49,
		from[1] + ((to[1] - from[1]) * i) / 49,
	]);

it("says when this train runs, on track from another one", () => {
	const tracks = traceLegs(TIGHT_CHANGE.legs)?.filter(
		(leg) => leg.mode !== "walk"
	);
	assert.isDefined(tracks);
	const later = TIGHT_CHANGE.legs.map((leg) => ({
		...leg,
		arrives: leg.arrives + 600_000,
		departs: leg.departs + 600_000,
	}));
	const journey = {
		arrivalsIfMissed: new Map([[later[1], at("08:52")]]),
		arrives: later[1].arrives,
		arrivesIfChangeMissed: at("08:52"),
		departs: later[0].departs,
		legs: later,
	};

	const labels = routeLabels(journey, tracks);
	expect(labels.map(({ time }) => time)).toEqual(["7:59", "8:40", "8:42"]);
	expect(labels[1].lines.map((text) => text.replaceAll("\u00A0", " "))).toEqual(
		["Central, platform 16", "3 min to change", "Miss it, in at 8:52"]
	);

	const spots = routeSpots(tracks);
	const [[left, top], [right, bottom]] = cornersOf(spots);
	for (const { at: spot } of labels) {
		expect(spot[0]).toBeGreaterThanOrEqual(left - 0.001);
		expect(spot[0]).toBeLessThanOrEqual(right + 0.001);
		expect(spot[1]).toBeGreaterThanOrEqual(top - 0.001);
		expect(spot[1]).toBeLessThanOrEqual(bottom + 0.001);
	}
});

it("says where to get off before a walk, and where the walk ends", () => {
	const [first, second] = TIGHT_CHANGE.legs;
	const tracks = traceLegs([first, second])?.filter(
		(leg) => leg.mode !== "walk"
	);
	assert.isDefined(tracks);
	const walk = {
		arrives: second.arrives + 300_000,
		departs: second.arrives,
		from: second.to,
		mode: "walk" as const,
		path: [],
		to: WYNYARD,
	};
	const labels = routeLabels(
		{
			arrivalsIfMissed: new Map(),
			arrives: walk.arrives,
			arrivesIfChangeMissed: null,
			departs: first.departs,
			legs: [first, second, walk],
		},
		tracks
	);
	const [off, end] = labels.slice(-2);
	expect(off.lines).toEqual([stationName(second.to)]);
	expect(off.time).toBe(clockTime(second.arrives));
	expect(end).toEqual({
		at: stationSpot(WYNYARD),
		lines: ["Wynyard"],
		time: clockTime(walk.arrives),
	});
});

it("keeps labels off the line, each other and the edges", () => {
	const route = line([100, 340], [300, 560]);
	const placed = placeLabels(
		[
			label([100, 340], "Hornsby"),
			label([200, 450], "Chatswood"),
			label([300, 560], "Martin Place"),
		],
		route,
		AS_IS,
		SCREEN
	);
	expect(placed).toHaveLength(3);
	for (const box of placed) {
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(SCREEN.width);
		expect(box.y).toBeGreaterThanOrEqual(SCREEN.top);
		expect(box.y + box.height).toBeLessThanOrEqual(SCREEN.bottom);
		const covered = route.filter(
			([x, y]) =>
				x > box.x &&
				x < box.x + box.width &&
				y > box.y &&
				y < box.y + box.height
		);
		expect(covered).toHaveLength(0);
		for (const other of placed) {
			const isClear =
				other === box ||
				other.x >= box.x + box.width ||
				box.x >= other.x + other.width ||
				other.y >= box.y + box.height ||
				box.y >= other.y + other.height;
			expect(isClear).toBe(true);
		}
	}
});

it("leaves out a change with no room, but never an end", () => {
	const crowded: Spot[] = [
		[200, 440],
		[201, 441],
		[202, 442],
		[203, 443],
		[204, 444],
	];
	const placed = placeLabels(
		crowded.map((spot, index) =>
			label(spot, `Station ${index}`, "4 min to change", "Miss it, in at 8:52")
		),
		crowded,
		AS_IS,
		SCREEN
	);
	const shown = placed.map(({ lines: [name] }) => name);
	expect(shown).toContain("Station 0");
	expect(shown).toContain("Station 4");
	expect(placed.length).toBeLessThan(5);
});

it("leaves out a station the rider has moved out of view", () => {
	const route = line([100, 340], [300, 560]);
	const labels = [label([100, 340], "Hornsby"), label([300, 560], "Central")];
	const shown = (projection: typeof AS_IS) =>
		placeLabels(labels, route, projection, SCREEN).map(
			({ lines: [name] }) => name
		);
	expect(shown(AS_IS)).toEqual(["Hornsby", "Central"]);
	expect(shown({ scale: 1, x: 0, y: -60 })).toEqual(["Central"]);
	expect(shown({ scale: 1, x: 150, y: 0 })).toEqual(["Hornsby"]);
});

it("steps aside for the rider's dot beside their station", () => {
	const spot: Spot = [200, 440];
	const [alone] = placeLabels([label(spot, "Hornsby")], [], AS_IS, SCREEN);
	const startingBy = (rider: Spot) =>
		placeLabels([label(spot, "Hornsby")], [], AS_IS, SCREEN, rider)[0].x;
	expect(startingBy([210, 430])).toBe(alone.x + 12);
	expect(startingBy([180, 430])).toBe(alone.x);
	// Somewhere else along the way, it's no reason to move.
	expect(startingBy([300, 440])).toBe(alone.x);
});
