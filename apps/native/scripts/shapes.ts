/** Picks, trims and thins the timetable's track geometry, for the map's lines. */

import type { LineShape, Position, StationData } from "../lib/stations";
import { metresBetween } from "../lib/stations";

export type Point = [lat: number, lon: number];

export interface ShapeUse {
	id: string;
	/** Stations where trips on this shape stop. */
	stations: ReadonlySet<string>;
	/** How many times it's travelled in the window. */
	trips: number;
}

/**
 * The shapes to draw for a line: the most travelled first, then only those that
 * reach a station not yet on the map, which keeps branches and drops diversions.
 */
export const coveringShapes = (
	shapes: readonly ShapeUse[],
	served: ReadonlySet<string>
): string[] => {
	const uncovered = new Set(served);
	const chosen: string[] = [];
	const busiestFirst = [...shapes].sort(
		(a, b) => b.trips - a.trips || a.id.localeCompare(b.id)
	);
	for (const shape of busiestFirst) {
		let reachesNewStation = false;
		for (const station of shape.stations) {
			reachesNewStation = uncovered.delete(station) || reachesNewStation;
		}
		if (reachesNewStation) {
			chosen.push(shape.id);
		}
	}
	return chosen;
};

const METRES_PER_DEGREE = 111_320;

/** Metres from `p` to the segment `a`–`b`, on a flat projection. */
export const offSegment = (p: Point, a: Point, b: Point): number => {
	const scale = Math.cos((a[0] * Math.PI) / 180);
	const x = (point: Point) => (point[1] - a[1]) * scale * METRES_PER_DEGREE;
	const y = (point: Point) => (point[0] - a[0]) * METRES_PER_DEGREE;
	const length = x(b) ** 2 + y(b) ** 2;
	const along =
		length === 0
			? 0
			: Math.max(0, Math.min(1, (x(p) * x(b) + y(p) * y(b)) / length));
	return Math.hypot(x(p) - along * x(b), y(p) - along * y(b));
};

/** Douglas-Peucker: drops points that move the line less than the tolerance. */
export const simplify = (
	points: readonly Point[],
	toleranceMetres: number
): Point[] => {
	const keep = new Set([0, points.length - 1]);
	const spans = [[0, points.length - 1]];
	for (let span = spans.pop(); span; span = spans.pop()) {
		const [first, last] = span;
		let furthest = 0;
		let distance = toleranceMetres;
		for (let i = first + 1; i < last; i += 1) {
			const off = offSegment(points[i], points[first], points[last]);
			if (off > distance) {
				furthest = i;
				distance = off;
			}
		}
		if (furthest) {
			keep.add(furthest);
			spans.push([first, furthest], [furthest, last]);
		}
	}
	return points.filter((_, i) => keep.has(i));
};

/** A station's mark can sit this far from the track through it. */
export const STATION_REACH_METRES = 300;

/** Where the track first comes closest to a station. */
const firstCall = (metresOff: readonly number[]): number => {
	let at = metresOff.findIndex((off) => off <= STATION_REACH_METRES);
	while (metresOff[at + 1] < metresOff[at]) {
		at += 1;
	}
	return at;
};

/**
 * Cuts a track to the stretch between a line's own stations. Timetable shapes
 * run on past them, for the few services that carry on down another line.
 */
export const trimToStations = (
	points: readonly Point[],
	stations: readonly Position[]
): Point[] => {
	const metresOff = points.map(([lat, lon]) =>
		Math.min(...stations.map((s) => metresBetween({ lat, lon }, s)))
	);
	const start = firstCall(metresOff);
	const end = points.length - 1 - firstCall(metresOff.toReversed());
	return points.slice(start, end + 1);
};

const toPoint = ({ lat, lon }: Position): Point => [lat, lon];

/** Validate the rounded, simplified geometry the map will actually draw. */
export function validateTracks(
	{ stations, lines }: StationData,
	tracks: readonly LineShape[]
): void {
	const known = new Set(lines.map(({ id }) => id));
	for (const { line, points } of tracks) {
		if (!known.has(line) || points.length < 2) {
			throw new Error(`Invalid track for ${line}`);
		}
		for (const end of [points[0], ...points.slice(-1)]) {
			const atStation = stations.some(
				(station) =>
					station.lines.includes(line) &&
					offSegment(toPoint(station), end, end) <= STATION_REACH_METRES
			);
			if (!atStation) {
				throw new Error(
					`Track for ${line} ends away from its stations at ${end}`
				);
			}
		}
	}

	for (const station of stations) {
		const point = toPoint(station);
		for (const line of station.lines) {
			const covered = tracks.some(
				(track) =>
					track.line === line &&
					track.points.some(
						(end, i, points) =>
							i > 0 &&
							offSegment(point, points[i - 1], end) <= STATION_REACH_METRES
					)
			);
			if (!covered) {
				throw new Error(`No ${line} track at ${station.name}`);
			}
		}
	}
}
