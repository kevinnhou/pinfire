import { describe, expect, it } from "vitest";

import { stationLabels } from "./station-labels";

const central = {
	latitude: -33.884,
	latitudeDelta: 0.002,
	longitude: 151.206,
	longitudeDelta: 0.001,
};

describe("stationLabels", () => {
	it("hides names at the zoom threshold and keeps them hidden further out", () => {
		const near = stationLabels([], central);
		const wide = stationLabels(near, { ...central, latitudeDelta: 0.07 });

		expect(near.map((station) => station.name)).toEqual(["Central"]);
		expect(wide).toEqual([]);
		expect(stationLabels(wide, { ...central, latitudeDelta: 0.55 })).toBe(wide);
	});

	it("keeps the same labels through small pans and zooms", () => {
		const names = stationLabels([], central);
		const shifted = { ...central, latitude: -33.885, latitudeDelta: 0.003 };

		expect(stationLabels(names, shifted)).toBe(names);
	});

	it("updates the names even when their count stays the same", () => {
		const names = stationLabels([], central);
		const townHall = { ...central, latitude: -33.874, longitude: 151.207 };

		const next = stationLabels(names, townHall);
		expect(next.map((station) => station.name)).toEqual(["Town Hall"]);
	});
});
