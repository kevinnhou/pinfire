import { expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import {
	LETTERS,
	MATCHES,
	NEARBY,
	sectionCells,
	stationSections,
} from "./station-sections";
import { byDistance } from "./stations";

const { stations } = STATION_DATA;
const nearestFirst = byDistance(stations, { lat: -33.883, lon: 151.207 });
const keys = (...args: Parameters<typeof stationSections>) =>
	stationSections(...args).map(({ key }) => key);

it("lists every station from A to Z without a location", () => {
	const sections = stationSections("", undefined);
	expect(sections.map(({ key }) => key)).toEqual(LETTERS);
	expect(sections.flatMap(({ data }) => data)).toEqual(stations);
});

it("only adds Nearby on top once there's a location", () => {
	const [nearby, ...rest] = stationSections("", nearestFirst);
	expect(nearby.key).toBe(NEARBY);
	expect(rest).toEqual(stationSections("", undefined));
});

it("lists the closest match first when typing", () => {
	expect(keys("park", nearestFirst)).toEqual([MATCHES]);
	const [{ data }] = stationSections("park", nearestFirst);
	expect(data[0].name).toBe("Hurlstone Park");
});

it("falls back to Nearby when nothing matches", () => {
	expect(keys("zzz", nearestFirst)).toEqual([NEARBY]);
	expect(keys("zzz", undefined)).toEqual([]);
});

it("places a header, the rows and a footer for each section", () => {
	const sections = [
		{ data: [], key: NEARBY },
		{ data: stations.slice(0, 2), key: "A" },
	];
	const height = (key: string) => (key === NEARBY ? 300 : 40);
	expect(sectionCells(sections, height, 80)).toStrictEqual([
		{ length: 300, offset: 0 },
		{ length: 0, offset: 300 },
		{ length: 40, offset: 300 },
		{ length: 80, offset: 340 },
		{ length: 80, offset: 420 },
		{ length: 0, offset: 500 },
	]);
});
