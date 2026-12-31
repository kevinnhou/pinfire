/** Picks and thins the timetable's track geometry, for drawing lines on a map. */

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
const offSegment = (p: Point, a: Point, b: Point): number => {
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
