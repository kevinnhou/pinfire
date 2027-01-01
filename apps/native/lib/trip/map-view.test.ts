import { expect, it } from "vitest";

import { toSpot } from "../playback/map-space";
import { toVec } from "../track";
import type { Corners, Window } from "./map-view";
import { cameraFor, fitted, isCloseTo, projectionOf } from "./map-view";

const SCREEN: Window = { bottom: 460, top: 60, width: 393 };
const HORNSBY = toSpot(toVec({ lat: -33.7029, lon: 151.0983 }));
const MARTIN_PLACE = toSpot(toVec({ lat: -33.8678, lon: 151.2114 }));
const TRIP: Corners = [HORNSBY, MARTIN_PLACE];

const shown = ([x, y]: Corners[number], to: ReturnType<typeof fitted>) => ({
	x: x * to.scale + to.x,
	y: y * to.scale + to.y,
});

it("works out where the map puts everything from two places", () => {
	expect(
		projectionOf(
			[
				[0, 0],
				[3, 4],
			],
			[
				{ x: 10, y: 20 },
				{ x: 40, y: 60 },
			]
		)
	).toEqual({ scale: 10, x: 10, y: 20 });
});

it("fits a trip in the clear part of the screen, in the middle of it", () => {
	const next = fitted(TRIP, SCREEN);
	const [a, b] = TRIP.map((spot) => shown(spot, next));
	expect((a.x + b.x) / 2).toBeCloseTo(SCREEN.width / 2);
	expect((a.y + b.y) / 2).toBeCloseTo((SCREEN.top + SCREEN.bottom) / 2);
	for (const { x, y } of [a, b]) {
		expect(x).toBeGreaterThan(0);
		expect(x).toBeLessThan(SCREEN.width);
		expect(y).toBeGreaterThan(SCREEN.top);
		expect(y).toBeLessThan(SCREEN.bottom);
	}
});

it("doesn't zoom right in on a short trip", () => {
	const [x, y] = HORNSBY;
	const next = fitted([HORNSBY, [x, y + 0.0001]], SCREEN);
	expect(next.scale).toBe(2 ** 13);
});

it("aims the camera where the trip then fits", () => {
	const altitude = 80_000;
	const now = { scale: 1500, x: 20, y: 90 };
	const middle = { x: 196, y: 275 };
	const next = fitted(TRIP, SCREEN);
	const camera = cameraFor({ altitude, middle, projection: now }, next);
	expect(camera.altitude).toBeCloseTo((altitude * now.scale) / next.scale);
	// The same place on the glass now shows the camera's new centre.
	const { latitude, longitude } = camera.center;
	const centre = shown(toSpot(toVec({ lat: latitude, lon: longitude })), next);
	expect(centre.x).toBeCloseTo(middle.x, 3);
	expect(centre.y).toBeCloseTo(middle.y, 3);
});

it("stays put when it's about there already", () => {
	const next = fitted(TRIP, SCREEN);
	expect(isCloseTo(TRIP, { ...next, x: next.x + 4 }, next)).toBe(true);
	expect(isCloseTo(TRIP, { ...next, x: next.x + 9 }, next)).toBe(false);
	expect(isCloseTo(TRIP, { ...next, scale: next.scale * 1.2 }, next)).toBe(
		false
	);
});
