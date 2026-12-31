import { describe, expect, it } from "vitest";

import { LINE_SHAPES } from "../data/shapes.gen";
import { STATION_DATA } from "../data/stations.gen";
import type { Position } from "../lib/stations";
import type { Point } from "./shapes";
import {
	coveringShapes,
	offSegment,
	STATION_REACH_METRES,
	simplify,
	trimToStations,
} from "./shapes";

const shape = (id: string, trips: number, ...stations: string[]) => ({
	id,
	stations: new Set(stations),
	trips,
});

describe("coveringShapes", () => {
	it("keeps each branch and drops shapes that add no station", () => {
		const shapes = [
			shape("diversion", 2, "a", "b"),
			shape("main", 100, "a", "b", "c"),
			shape("branch", 40, "a", "d"),
		];

		expect(coveringShapes(shapes, new Set(["a", "b", "c", "d"]))).toStrictEqual(
			["main", "branch"]
		);
	});

	it("ignores stations the line doesn't regularly serve", () => {
		const shapes = [shape("main", 10, "a"), shape("event", 1, "a", "park")];

		expect(coveringShapes(shapes, new Set(["a"]))).toStrictEqual(["main"]);
	});
});

describe("simplify", () => {
	it("drops points on a straight run and keeps corners", () => {
		const points: Point[] = [
			[-33.9, 151],
			[-33.9, 151.001],
			[-33.9, 151.002],
			[-33.89, 151.002],
		];

		expect(simplify(points, 10)).toStrictEqual([
			points[0],
			points[2],
			points[3],
		]);
	});

	it("leaves a two-point line alone", () => {
		const points: Point[] = [
			[-33.9, 151],
			[-33.8, 151],
		];

		expect(simplify(points, 10)).toStrictEqual(points);
	});
});

describe("trimToStations", () => {
	const at = (lon: number): Point => [-33.9, lon];
	const station = (lon: number) => ({ lat: -33.9, lon });

	it("cuts the track back to the line's own stations at both ends", () => {
		const points = [at(151), at(151.01), at(151.02), at(151.03), at(151.04)];

		expect(
			trimToStations(points, [station(151.01), station(151.03)])
		).toStrictEqual(points.slice(1, 4));
	});

	it("keeps a loop that comes back through where it began", () => {
		const loop = [at(151.01), at(151.02), at(151.03), at(151.01)];
		const points = [at(151), ...loop, at(151)];

		expect(
			trimToStations(points, [station(151.01), station(151.03)])
		).toStrictEqual(loop);
	});
});

// Run after regenerating: the map and the station cards have to agree.
describe("the generated tracks", () => {
	const toPoint = ({ lat, lon }: Position): Point => [lat, lon];
	const near = (station: Point, a: Point, b: Point) =>
		offSegment(station, a, b) <= STATION_REACH_METRES;

	it("start and end at a station of their line", () => {
		const strays = LINE_SHAPES.filter(({ line, points }) => {
			const served = STATION_DATA.stations.filter((s) =>
				s.lines.includes(line)
			);
			return [points[0], ...points.slice(-1)].some(
				(end) => !served.some((s) => near(toPoint(s), end, end))
			);
		}).map(({ line }) => line);

		expect(strays).toStrictEqual([]);
	});

	it("pass every station that lists their line", () => {
		const missed = STATION_DATA.stations.flatMap((station) =>
			station.lines
				.filter(
					(line) =>
						!LINE_SHAPES.some(
							(track) =>
								track.line === line &&
								track.points.some(
									(point, i) =>
										i > 0 && near(toPoint(station), track.points[i - 1], point)
								)
						)
				)
				.map((line) => `${line} ${station.name}`)
		);

		expect(missed).toStrictEqual([]);
	});
});
