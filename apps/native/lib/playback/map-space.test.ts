import { expect, it } from "vitest";

import { toVec } from "../track";
import type { Spot } from "./map-space";
import { along, toCoordinate, toSpot } from "./map-space";

it("turns a place into a spot and back", () => {
	const richmond = { lat: -33.599, lon: 150.7525 };
	const { latitude, longitude } = toCoordinate(toSpot(toVec(richmond)));

	expect(latitude).toBeCloseTo(richmond.lat, 9);
	expect(longitude).toBeCloseTo(richmond.lon, 9);
});

it("goes along a path at an even speed", () => {
	const path: Spot[] = [
		[0, 0],
		[30, 0],
		[30, 10],
	];

	expect(along(path, 0)).toEqual([0, 0]);
	expect(along(path, 0.5)).toEqual([20, 0]);
	expect(along(path, 1)).toEqual([30, 10]);
});
