import { expect, it } from "vitest";

import { resample, toPosition, toVec } from "./track";

it("resamples at an even spacing and keeps both ends", () => {
	const path = resample([
		[0, 0],
		[70, 0],
		[70, 30],
	]);

	expect(path).toEqual([
		[0, 0],
		[25, 0],
		[50, 0],
		[70, 5],
		[70, 30],
	]);
});

it("turns a place into metres and back", () => {
	const gadigal = { lat: -33.873_87, lon: 151.208_51 };
	const { lat, lon } = toPosition(toVec(gadigal));

	expect(lat).toBeCloseTo(gadigal.lat, 9);
	expect(lon).toBeCloseTo(gadigal.lon, 9);
});
