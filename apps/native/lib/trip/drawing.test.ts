import type { Journey } from "@pinfire/trips/journey";
import { assert, expect, it } from "vitest";
import { lastOf } from "../last-of";
import { LONG_RIDE, MORNINGS, TIGHT_CHANGE } from "../playback/fixtures";
import type { Route } from "./drawing";
import { drawingFor, tripNetwork } from "./drawing";
import { routeLabels } from "./labels";
import type { Option } from "./options";

const wayOn = (legs: Journey["legs"]): Option => ({
	arrivalsIfMissed: new Map(),
	arrives: lastOf(legs).arrives,
	arrivesIfChangeMissed: null,
	departs: legs[0].departs,
	legs,
});
const WAY = wayOn(TIGHT_CHANGE.legs);
const OTHER_WAY = wayOn(LONG_RIDE.legs);
const NO_TRACK = wayOn(
	LONG_RIDE.legs.map((leg) =>
		leg.mode === "walk"
			? leg
			: { ...leg, stops: [{ ...leg.stops[0], station: "0" }, ...leg.stops] }
	)
);

const routeFor = (way: Option): Route => {
	const drawing = drawingFor(way, "nothing");
	assert(typeof drawing === "object");
	return drawing;
};

it("draws the whole network only without a trip", () => {
	expect(drawingFor(undefined, "nothing")).toBe("network");
	expect(drawingFor(undefined, routeFor(WAY))).toBe("network");
});

it("draws nothing for a trip the app opens with, until its way is found", () => {
	expect(drawingFor("finding", "nothing")).toBe("nothing");
	expect(routeFor(WAY).rides).toHaveLength(2);
});

it("keeps what's drawn while a way is found", () => {
	const route = routeFor(WAY);
	expect(drawingFor("finding", route)).toBe(route);
	expect(drawingFor("finding", "network")).toBe("network");
});

it("draws nothing for a trip with no way, whatever was there", () => {
	for (const drawn of ["network", "nothing", routeFor(WAY)] as const) {
		expect(drawingFor("none", drawn)).toBe("nothing");
		expect(drawingFor(NO_TRACK, drawn)).toBe("nothing");
	}
});

it("keeps the same route for another train that runs the same way", () => {
	const route = routeFor(WAY);
	const later = wayOn(
		WAY.legs.map((leg) => ({
			...leg,
			arrives: leg.arrives + 600_000,
			departs: leg.departs + 600_000,
		}))
	);
	expect(drawingFor(later, route)).toBe(route);
});

it("replaces the route of another trip", () => {
	const route = drawingFor(OTHER_WAY, routeFor(WAY));
	expect(route).toEqual(routeFor(OTHER_WAY));
});

it.each(Object.entries(MORNINGS))(
	"names every station, and only hides the ones with labels: %s",
	(_, { legs }) => {
		const way = wayOn(legs);
		const { rides } = routeFor(way);
		const { stations } = tripNetwork(rides);
		const used = new Set(
			rides.flatMap((leg) => leg.stops.map((stop) => stop.station))
		);
		expect(stations).toHaveLength(used.size);
		expect(stations.every(({ name }) => name !== "")).toBe(true);
		const labelled = routeLabels(way, rides).map(
			({ lines: [name] }) => name.split(",")[0]
		);
		const hidden = stations.filter(({ hidesName }) => hidesName);
		expect(hidden.length).toBeGreaterThan(1);
		for (const { name } of hidden) {
			expect(labelled).toContain(name);
		}
	}
);

it("has no lines or stations to draw without a train", () => {
	expect(tripNetwork([])).toMatchObject({ paths: [], stations: [] });
});
