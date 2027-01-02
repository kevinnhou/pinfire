import { describe, expect, it } from "vitest";

import type { Vec } from "../lib/track";
import { coveringShapes, trimToStations } from "./shapes";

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

describe("trimToStations", () => {
	const at = (metres: number): Vec => [metres, 0];

	it("cuts the track back to the line's own stations at both ends", () => {
		const points = [at(0), at(1000), at(2000), at(3000), at(4000)];

		expect(trimToStations(points, [at(1000), at(3000)])).toStrictEqual(
			points.slice(1, 4)
		);
	});

	it("keeps a loop that comes back through where it began", () => {
		const loop = [at(1000), at(2000), at(3000), at(1000)];
		const points = [at(0), ...loop, at(0)];

		expect(trimToStations(points, [at(1000), at(3000)])).toStrictEqual(loop);
	});
});
