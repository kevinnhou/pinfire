import { describe, expect, it } from "vitest";

import type { Point } from "./shapes";
import { coveringShapes, simplify } from "./shapes";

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
