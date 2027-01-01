/** Turns timetable track into the network the map draws. */

import type {
	NetworkCall,
	NetworkPath,
	NetworkStation,
	RailNetwork,
} from "../../lib/network";
import type { LineShape, Station, StationData } from "../../lib/stations";
import type { Vec } from "../../lib/track";
import { between, toVec } from "../../lib/track";
import type { Stretch } from "./corridors";
import { findCorridors } from "./corridors";
import { isOnPath, keyPoints, radians, turnAt } from "./geometry";
import type { Track } from "./merge";
import { cleanTrack, joinHalves, mergeTracks } from "./merge";
import { LOOP_SAMPLES } from "./neighbours";
import { orderLines } from "./order";

const STORED_TOLERANCE_METRES = 2;
/** A line is already drawn where an earlier path of its own is this close. */
const REPEAT_METRES = 3;
/**
 * Track kept beyond the drawn part. The map smooths over up to about 2 km when
 * zoomed out, and both sides of a join need the same surroundings to line up.
 */
const JOIN_SAMPLES = 120;
/** Drawn overlap, so a join starts where both sides already line up. */
const OVERLAP_SAMPLES = 8;

const MAX_BEND = radians(25);
/** Merging can move Central's lines this far from its mark. */
const STATION_REACH_METRES = 350;

/** A merged path, with everything known about each sample. */
interface MergedPath extends Track {
	/** Half line widths left of the shared track, looking along the path. */
	sides: number[];
	stretches: Stretch[];
}

/** The part of a merged path that nothing else draws. */
interface Section {
	first: number;
	last: number;
	merged: MergedPath;
}

const mergedPaths = (
	tracks: readonly LineShape[],
	metro: ReadonlySet<string>
): MergedPath[] => {
	const cleaned = tracks.map(({ line, points }) => ({
		line,
		points: cleanTrack(points.map(([lat, lon]) => toVec({ lat, lon }))),
	}));
	const merged = mergeTracks(joinHalves(cleaned), (line) => metro.has(line));
	const corridors = findCorridors(merged);
	const orders = orderLines(merged, corridors);

	return merged.map(({ line, points }, path) => {
		const stretches = corridors.stretches[path];
		const sides = stretches.flatMap(({ corridor, facing, first, last }) => {
			const order = orders[corridor];
			const side = order.length - 1 - 2 * order.indexOf(line);
			return new Array<number>(last - first + 1).fill(side * facing);
		});
		return { line, points, sides, stretches };
	});
};

/**
 * Where a path's drawing starts. City Circle lines start at Central and come
 * back through it, and the pass that carries on gives the cleaner line.
 */
const firstNewSample = ({ points }: MergedPath): number =>
	points.findIndex(
		(point, i) =>
			!isOnPath(point, points.slice(i + LOOP_SAMPLES), REPEAT_METRES)
	);

/** Branches repeat the trunk they leave. Keeps only what's new in each path. */
const newSections = (paths: readonly MergedPath[]): Section[] => {
	const sections: Section[] = [];
	for (const [p, merged] of paths.entries()) {
		const { line, points } = merged;
		const drawn = paths
			.slice(0, p)
			.filter((earlier) => earlier.line === line)
			.map((earlier) => earlier.points);
		const begin = firstNewSample(merged);
		const isNew = (i: number): boolean => {
			const lastLap = points.slice(begin, Math.max(begin, i - LOOP_SAMPLES));
			return ![...drawn, lastLap].some((path) =>
				isOnPath(points[i], path, REPEAT_METRES)
			);
		};
		let start: number | undefined;
		for (let i = begin; i <= points.length; i += 1) {
			if (i < points.length && isNew(i)) {
				start ??= i;
			} else if (start !== undefined) {
				sections.push({
					first: Math.max(0, start - OVERLAP_SAMPLES),
					last: Math.min(points.length - 1, i - 1 + OVERLAP_SAMPLES),
					merged,
				});
				start = undefined;
			}
		}
	}
	return sections;
};

interface StoredSection extends Section {
	/** Metres along the stored path at one of the merged path's samples. */
	metresAt: (sample: number) => number;
	path: NetworkPath;
}

const store = (section: Section): StoredSection => {
	const { merged } = section;
	const from = Math.max(0, section.first - JOIN_SAMPLES);
	const to = Math.min(merged.points.length, section.last + JOIN_SAMPLES + 1);
	const points = merged.points.slice(from, to);
	const sides = merged.sides.slice(from, to);
	const steps = sides.flatMap((side, i) =>
		i > 0 && side !== sides[i - 1] ? [i - 1, i] : []
	);
	const kept = keyPoints(points, steps, STORED_TOLERANCE_METRES);
	const rounded = kept.map(
		(i): Vec => [Math.round(points[i][0]), Math.round(points[i][1])]
	);

	// Measured on what's stored, since dropping points shortens the path a bit.
	const along = [0];
	for (let i = 1; i < kept.length; i += 1) {
		along.push(along[i - 1] + between(rounded[i], rounded[i - 1]));
	}
	const metresAt = (sample: number): number => {
		const i = sample - from;
		const next = Math.max(
			1,
			kept.findIndex((key) => key >= i)
		);
		const share = (i - kept[next - 1]) / (kept[next] - kept[next - 1]);
		return Math.round(
			along[next - 1] + share * (along[next] - along[next - 1])
		);
	};

	let previous = [0, 0, 0];
	const changes = kept.flatMap((i, k) => {
		const next = [...rounded[k], sides[i]];
		const change = next.map((value, axis) => value - previous[axis]);
		previous = next;
		return change;
	});
	return {
		...section,
		metresAt,
		path: {
			draw: [metresAt(section.first), metresAt(section.last)],
			line: merged.line,
			points: changes,
		},
	};
};

interface Call extends NetworkCall {
	corridor: number;
	line: string;
	metres: number;
}

/** The nearest point to a station on each corridor its lines run along. */
const callsNear = (
	{ lat, lines, lon }: Station,
	sections: readonly StoredSection[]
): Call[] => {
	const mark = toVec({ lat, lon });
	const closest = new Map<string, Call>();
	for (const [path, { first, last, merged, metresAt }] of sections.entries()) {
		const { line, points, stretches } = merged;
		if (!lines.includes(line)) {
			continue;
		}
		for (const { corridor, facing, ...stretch } of stretches) {
			const key = `${corridor} ${line}`;
			const end = Math.min(last, stretch.last);
			for (let i = Math.max(first, stretch.first); i <= end; i += 1) {
				const metres = between(mark, points[i]);
				if (metres < (closest.get(key)?.metres ?? STATION_REACH_METRES)) {
					const at = metresAt(i);
					closest.set(key, { at, corridor, facing, line, metres, path });
				}
			}
		}
	}
	return [...closest.values()];
};

/** Puts as many lines as possible into one bundle, then the rest likewise. */
const toStation = (
	station: Station,
	sections: readonly StoredSection[]
): NetworkStation => {
	const calls = callsNear(station, sections);
	const bundles: NetworkCall[][] = [];
	const waiting = new Set(station.lines);
	while (waiting.size > 0) {
		const unplaced = calls.filter(({ line }) => waiting.has(line));
		const groups = Map.groupBy(unplaced, ({ corridor }) => corridor);
		const [bundle] = [...groups.values()].sort(
			(a, b) => b.length - a.length || a[0].metres - b[0].metres
		);
		if (!bundle) {
			throw new Error(`No ${[...waiting]} track at ${station.name}`);
		}
		for (const { line } of bundle) {
			waiting.delete(line);
		}
		bundles.push(
			bundle.map(({ at, facing, path }) => ({
				at,
				facing: facing === bundle[0].facing ? 1 : -1,
				path,
			}))
		);
	}
	return { bundles, id: station.id };
};

const checkBends = (paths: readonly Track[]): void => {
	for (const { line, points } of paths) {
		for (let i = 1; i < points.length - 1; i += 1) {
			if (turnAt(points, i) > MAX_BEND) {
				throw new Error(`Sharp bend on ${line} at ${points[i]}`);
			}
		}
	}
};

export const buildNetwork = (
	{ lines, stations }: StationData,
	tracks: readonly LineShape[]
): RailNetwork => {
	const metro = new Set(
		lines.filter(({ mode }) => mode === "metro").map(({ id }) => id)
	);
	const paths = mergedPaths(tracks, metro);
	checkBends(paths);
	const sections = newSections(paths).map(store);
	return {
		paths: sections.map(({ path }) => path),
		stations: stations.map((station) => toStation(station, sections)),
	};
};
