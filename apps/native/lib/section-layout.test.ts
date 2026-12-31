import { describe, expect, it } from "vitest";

import { sectionCells } from "./section-layout";

describe("sectionCells", () => {
	it("counts a header, the rows and a footer for each section", () => {
		expect(sectionCells([2, 1], 40, 80)).toStrictEqual([
			{ length: 40, offset: 0 },
			{ length: 80, offset: 40 },
			{ length: 80, offset: 120 },
			{ length: 0, offset: 200 },
			{ length: 40, offset: 200 },
			{ length: 80, offset: 240 },
			{ length: 0, offset: 320 },
		]);
	});

	it("starts below whatever sits above the first section", () => {
		expect(sectionCells([1], 40, 80, 100)).toStrictEqual([
			{ length: 40, offset: 100 },
			{ length: 80, offset: 140 },
			{ length: 0, offset: 220 },
		]);
	});
});
