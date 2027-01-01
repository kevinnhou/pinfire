import { expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import {
	lettersOf,
	MATCHES,
	sectionCells,
	stationSections,
	TOP,
} from "./station-sections";
import { byDistance } from "./stations";

const { stations } = STATION_DATA;
const nearestFirst = byDistance(stations, { lat: -33.883, lon: 151.207 });
const keys = (...args: Parameters<typeof stationSections>) =>
	stationSections(...args).map(({ key }) => key);

const PLAIN = { hasTop: false };
const FOUND = { hasTop: true, nearestFirst };

it("lists every station from A to Z", () => {
	const sections = stationSections("", PLAIN);
	expect(sections.map(({ key }) => key)).toEqual(lettersOf());
	expect(sections.flatMap(({ data }) => data)).toEqual(stations);
});

it("puts the ones to offer first on top", () => {
	const [top, ...rest] = stationSections("", FOUND);
	expect(top.key).toBe(TOP);
	expect(rest).toEqual(stationSections("", PLAIN));
});

it("leaves out the other end of the trip", () => {
	const [first] = stations;
	const listed = (query: string) =>
		stationSections(query, { except: first.id, hasTop: false }).flatMap(
			({ data }) => data
		);
	expect(listed("")).toEqual(stations.slice(1));
	expect(listed(first.name)).not.toContain(first);
});

it("has no letter to jump to without a station for it", () => {
	const jannali = stations.find(({ name }) => name === "Jannali");
	expect(lettersOf()).toContain("J");
	expect(lettersOf(jannali?.id)).not.toContain("J");
	expect(lettersOf(stations[0].id)).toEqual(lettersOf());
});

it("lists the closest match first when typing", () => {
	expect(keys("park", FOUND)).toEqual([MATCHES]);
	const [{ data }] = stationSections("park", FOUND);
	expect(data[0].name).toBe("Hurlstone Park");
});

it("falls back to the ones on top when nothing matches", () => {
	expect(keys("zzz", FOUND)).toEqual([TOP]);
	expect(keys("zzz", PLAIN)).toEqual([]);
});

it("places a header, the rows and a footer for each section", () => {
	const sections = [
		{ data: [], key: TOP },
		{ data: stations.slice(0, 2), key: "A" },
	];
	const height = (key: string) => (key === TOP ? 300 : 40);
	expect(sectionCells(sections, height, 80)).toStrictEqual([
		{ length: 300, offset: 0 },
		{ length: 0, offset: 300 },
		{ length: 40, offset: 300 },
		{ length: 80, offset: 340 },
		{ length: 80, offset: 420 },
		{ length: 0, offset: 500 },
	]);
});
