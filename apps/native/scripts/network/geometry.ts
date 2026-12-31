/** Flat geometry in metres, for joining and merging track. */

import { NETWORK_ORIGIN } from "../../lib/network";
import type { Position } from "../../lib/stations";

export type Vec = readonly [east: number, north: number];

/** Every path is sampled at this spacing, so an index is a distance along it. */
export const SAMPLE_METRES = 25;

const METRES_PER_DEGREE = 111_320;
const EAST_SCALE =
	METRES_PER_DEGREE * Math.cos((NETWORK_ORIGIN.lat * Math.PI) / 180);

export const toVec = ({ lat, lon }: Position): Vec => [
	(lon - NETWORK_ORIGIN.lon) * EAST_SCALE,
	(lat - NETWORK_ORIGIN.lat) * METRES_PER_DEGREE,
];

export const radians = (degrees: number): number => (degrees * Math.PI) / 180;

export const between = (a: Vec, b: Vec): number =>
	Math.hypot(a[0] - b[0], a[1] - b[1]);

export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1];

/** Positive when `b` points left of `a`. */
export const cross = (a: Vec, b: Vec): number => a[0] * b[1] - a[1] * b[0];

export const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];

/** The unit direction of travel at a sample, read over `reach` either side. */
export const headingAt = (
	path: readonly Vec[],
	index: number,
	reach: number
): Vec => {
	const from = path[Math.max(0, index - reach)];
	const to = path[Math.min(path.length - 1, index + reach)];
	const length = between(from, to) || 1;
	return [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
};

/** How far the path turns at a point, in radians. */
export const turnAt = (path: readonly Vec[], index: number): number => {
	const into = minus(path[index], path[index - 1]);
	const out = minus(path[index + 1], path[index]);
	return Math.abs(Math.atan2(cross(into, out), dot(into, out)));
};

/** Drops points too close together to give a reliable direction. */
export const thin = (path: readonly Vec[], metres: number): Vec[] => {
	const kept = [path[0]];
	for (const point of path) {
		if (between(point, kept.at(-1) ?? point) >= metres) {
			kept.push(point);
		}
	}
	return kept;
};

const FOLD = radians(110);

/**
 * TfNSW's track doubles back on itself in places, such as Waverton, Mascot and
 * Central. No train turns that sharply, so this cuts the shorter leg of each.
 */
export const unfold = (path: readonly Vec[]): Vec[] => {
	const points = [...path];
	let i = 1;
	while (i < points.length - 1) {
		if (turnAt(points, i) > FOLD) {
			const before = between(points[i], points[i - 1]);
			const after = between(points[i + 1], points[i]);
			points.splice(before < after && i > 1 ? i - 1 : i, 1);
			i = Math.max(1, i - 2);
		} else {
			i += 1;
		}
	}
	return points;
};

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

/** A moving average of `2 * reach + 1` samples. The ends stay where they are. */
export const soften = (path: readonly Vec[], reach: number): Vec[] =>
	path.map((_, i) => {
		const span = Math.min(reach, i, path.length - 1 - i);
		let east = 0;
		let north = 0;
		for (let j = i - span; j <= i + span; j += 1) {
			east += path[j][0];
			north += path[j][1];
		}
		const count = 2 * span + 1;
		return [east / count, north / count];
	});

/** Metres from a point to the straight line between two others. */
const offChord = (point: Vec, from: Vec, to: Vec): number => {
	const chord = minus(to, from);
	const offset = minus(point, from);
	const share = dot(offset, chord) / (dot(chord, chord) || 1);
	const along = Math.max(0, Math.min(1, share));
	return Math.hypot(offset[0] - along * chord[0], offset[1] - along * chord[1]);
};

export const isOnPath = (
	point: Vec,
	path: readonly Vec[],
	metres: number
): boolean =>
	path.some((to, i) => i > 0 && offChord(point, path[i - 1], to) < metres);

/**
 * Douglas-Peucker: the indexes to keep so the path moves less than the
 * tolerance. Always keeps `corners`.
 */
export const keyPoints = (
	path: readonly Vec[],
	corners: readonly number[],
	tolerance: number
): number[] => {
	const kept = new Set([0, ...corners, path.length - 1]);
	const fixed = [...kept].sort((a, b) => a - b);
	const spans = fixed.slice(1).map((end, i) => [fixed[i], end]);
	for (let span = spans.pop(); span; span = spans.pop()) {
		const [first, last] = span;
		let furthest = 0;
		let distance = tolerance;
		for (let i = first + 1; i < last; i += 1) {
			const off = offChord(path[i], path[first], path[last]);
			if (off > distance) {
				furthest = i;
				distance = off;
			}
		}
		if (furthest) {
			kept.add(furthest);
			spans.push([first, furthest], [furthest, last]);
		}
	}
	return [...kept].sort((a, b) => a - b);
};
