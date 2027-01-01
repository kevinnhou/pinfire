/** Track as points on a flat plane, in metres from the network's origin. */

import { NETWORK_ORIGIN } from "./network";
import type { Position } from "./stations";

export type Vec = readonly [east: number, north: number];

/** Every path is sampled at this spacing, so an index is a distance along it. */
export const SAMPLE_METRES = 25;

export const METRES_PER_DEGREE = 111_320;
const EAST_SCALE =
	METRES_PER_DEGREE * Math.cos((NETWORK_ORIGIN.lat * Math.PI) / 180);

export const toVec = ({ lat, lon }: Position): Vec => [
	(lon - NETWORK_ORIGIN.lon) * EAST_SCALE,
	(lat - NETWORK_ORIGIN.lat) * METRES_PER_DEGREE,
];

export const toPosition = ([east, north]: Vec): Position => ({
	lat: NETWORK_ORIGIN.lat + north / METRES_PER_DEGREE,
	lon: NETWORK_ORIGIN.lon + east / EAST_SCALE,
});

export const between = (a: Vec, b: Vec): number =>
	Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Points at an even spacing, as near to `SAMPLE_METRES` as the length allows. */
export const resample = (path: readonly Vec[]): Vec[] => {
	const along = [0];
	for (let i = 1; i < path.length; i += 1) {
		along.push(along[i - 1] + between(path[i], path[i - 1]));
	}
	const length = along.at(-1) ?? 0;
	const steps = Math.max(2, Math.round(length / SAMPLE_METRES));
	let leg = 0;
	return Array.from({ length: steps + 1 }, (_, step) => {
		const target = (length * step) / steps;
		while (leg < path.length - 2 && along[leg + 1] < target) {
			leg += 1;
		}
		const share = (target - along[leg]) / (along[leg + 1] - along[leg] || 1);
		const [from, to] = [path[leg], path[leg + 1]];
		return [
			from[0] + share * (to[0] - from[0]),
			from[1] + share * (to[1] - from[1]),
		];
	});
};
