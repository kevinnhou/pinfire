import { describe, expect, it } from "vitest";

import type { Vec } from "./geometry";
import { keyPoints, resample, unfold } from "./geometry";

describe("unfold", () => {
	it("cuts track that doubles back on itself", () => {
		const path: Vec[] = [
			[0, 0],
			[1000, 0],
			[940, 5],
			[2000, 0],
		];

		const cut = unfold(path);

		expect(cut).toHaveLength(3);
		expect(cut[0]).toEqual([0, 0]);
		expect(cut.at(-1)).toEqual([2000, 0]);
	});

	it("keeps a tight curve", () => {
		const curve = Array.from({ length: 10 }, (_, i): Vec => {
			const angle = (i * Math.PI) / 9;
			return [200 * Math.cos(angle), 200 * Math.sin(angle)];
		});

		expect(unfold(curve)).toEqual(curve);
	});
});

it("resamples at an even spacing and keeps both ends", () => {
	const path = resample([
		[0, 0],
		[70, 0],
		[70, 30],
	]);

	expect(path).toEqual([
		[0, 0],
		[25, 0],
		[50, 0],
		[70, 5],
		[70, 30],
	]);
});

it("keeps the points that shape a path, and any it's told to", () => {
	const path: Vec[] = [
		[0, 0],
		[100, 1],
		[200, 0],
		[300, 80],
		[400, 0],
	];

	expect(keyPoints(path, [], 2)).toEqual([0, 2, 3, 4]);
	expect(keyPoints(path, [1], 2)).toEqual([0, 1, 2, 3, 4]);
});
