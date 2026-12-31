import { describe, expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import { wrappedNameSize } from "./name-size";

const LARGEST = 42;
const WIDTH = 220;

describe("wrappedNameSize", () => {
	it("shrinks a name with a word too long for the width", () => {
		const size = wrappedNameSize("International Airport", WIDTH, LARGEST);

		expect(size).toBeGreaterThan(33);
		// Any larger and "International" is wider than the column.
		expect(size).toBeLessThan(35.8);
	});

	it("leaves a name whose words all fit at full size", () => {
		expect(wrappedNameSize("Macquarie Park", WIDTH, LARGEST)).toBe(LARGEST);
		expect(wrappedNameSize("St Leonards", WIDTH, LARGEST)).toBe(LARGEST);
	});

	it("only touches the few two-word stations that need it", () => {
		const shrunk = STATION_DATA.stations
			.map(({ name }) => name)
			.filter((name) => name.includes(" "))
			.filter((name) => wrappedNameSize(name, WIDTH, LARGEST) < LARGEST);

		expect(shrunk).toEqual([
			"Edmondson Park",
			"Hills Showground",
			"International Airport",
		]);
	});

	it("goes back to full size when there is more room", () => {
		expect(wrappedNameSize("International Airport", 294, LARGEST)).toBe(
			LARGEST
		);
	});
});
