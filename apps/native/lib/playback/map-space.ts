/**
 * The map laid flat, as Apple draws it. A spot is in points at zoom 0, from the
 * network's origin, so a spot times `2 ** zoom` is points on screen.
 */
import { lastOf } from "../last-of";
import { NETWORK_ORIGIN } from "../network";
import type { Vec } from "../track";
import { toPosition } from "../track";
import { clamp, mix } from "./maths";

export type Spot = readonly [x: number, y: number];

const WORLD_POINTS = 256;
const EARTH_METRES = 40_075_016.7;
const RADIANS = Math.PI / 180;

/** Metres on the ground in one point at zoom 0, around Sydney. */
export const METRES_PER_POINT =
	(EARTH_METRES * Math.cos(NETWORK_ORIGIN.lat * RADIANS)) / WORLD_POINTS;

const northing = (lat: number): number => {
	"worklet";
	return Math.log(Math.tan(Math.PI / 4 + (lat * RADIANS) / 2));
};

const ORIGIN_NORTHING = northing(NETWORK_ORIGIN.lat);

export const toSpot = (vec: Vec): Spot => {
	const { lat, lon } = toPosition(vec);
	return [
		((lon - NETWORK_ORIGIN.lon) / 360) * WORLD_POINTS,
		((ORIGIN_NORTHING - northing(lat)) / (2 * Math.PI)) * WORLD_POINTS,
	];
};

export const toCoordinate = ([x, y]: Spot) => {
	"worklet";
	const north = ORIGIN_NORTHING - (y / WORLD_POINTS) * 2 * Math.PI;
	return {
		latitude: (2 * Math.atan(Math.exp(north)) - Math.PI / 2) / RADIANS,
		longitude: NETWORK_ORIGIN.lon + (x / WORLD_POINTS) * 360,
	};
};

const legsOf = (path: readonly Spot[]): number[] => {
	"worklet";
	return path
		.slice(1)
		.map(([x, y], i) => Math.hypot(x - path[i][0], y - path[i][1]));
};

export const lengthOf = (path: readonly Spot[]): number => {
	"worklet";
	return legsOf(path).reduce((sum, leg) => sum + leg, 0);
};

/** The spot a share of the way along a path. */
export const along = (path: readonly Spot[], share: number): Spot => {
	"worklet";
	let left = clamp(share, 0, 1) * lengthOf(path);
	for (const [i, leg] of legsOf(path).entries()) {
		if (left <= leg && leg > 0) {
			return [
				mix(path[i][0], path[i + 1][0], left / leg),
				mix(path[i][1], path[i + 1][1], left / leg),
			];
		}
		left -= leg;
	}
	return lastOf(path);
};
