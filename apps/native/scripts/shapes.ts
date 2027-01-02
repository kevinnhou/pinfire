/** Picks and trims the timetable's track geometry, for the map's lines. */

import type { StationData } from "../lib/stations";
import type { Vec } from "../lib/track";
import { between, toPosition, toVec } from "../lib/track";
import { isOnPath } from "./network/geometry";
import type { Track } from "./network/merge";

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
	points: readonly Vec[],
	stations: readonly Vec[]
): Vec[] => {
	const metresOff = points.map((point) =>
		Math.min(...stations.map((station) => between(point, station)))
	);
	const start = firstCall(metresOff);
	const end = points.length - 1 - firstCall(metresOff.toReversed());
	return points.slice(start, end + 1);
};

/** Checks each line's track reaches its stations, and starts and ends at one. */
export function validateTracks(
	{ stations, lines }: StationData,
	tracks: readonly Track[]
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
					between(toVec(station), end) <= STATION_REACH_METRES
			);
			if (!atStation) {
				const { lat, lon } = toPosition(end);
				throw new Error(
					`Track for ${line} ends away from its stations at ${lat},${lon}`
				);
			}
		}
	}

	for (const station of stations) {
		const mark = toVec(station);
		for (const line of station.lines) {
			const covered = tracks.some(
				(track) =>
					track.line === line &&
					isOnPath(mark, track.points, STATION_REACH_METRES)
			);
			if (!covered) {
				throw new Error(`No ${line} track at ${station.name}`);
			}
		}
	}
}
