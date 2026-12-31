import { describe, expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import { byDistance, formatDistance, searchStations } from "./stations";

const { lines, stations } = STATION_DATA;
const names = (query: string) =>
	searchStations(stations, query).map((station) => station.name);
const onLine = (line: string) =>
	stations
		.filter((station) => station.lines.includes(line))
		.map((station) => station.name);
const named = (name: string) => {
	const station = stations.find((candidate) => candidate.name === name);
	if (!station) {
		throw new Error(`No station called ${name}`);
	}
	return station;
};

describe("searchStations", () => {
	it("matches the start of any word, names that start with it first", () => {
		const found = names("par");
		expect(found[0]).toBe("Parramatta");
		expect(found).toContain("Olympic Park");
		expect(found).not.toContain("Sydenham");
	});

	it("needs every typed word", () => {
		expect(names("bondi j")).toEqual(["Bondi Junction"]);
	});

	it.each([
		["saint james", "St James"],
		["ST. JAMES", "St James"],
		["mt druitt", "Mount Druitt"],
		["king's cross", "Kings Cross"],
		["kuringgai", "Mount Kuring-gai"],
		["kuring gai", "Mount Kuring-gai"],
	])("finds %s", (query, expected) => {
		expect(names(query)).toEqual([expected]);
	});

	it("returns nothing for a blank or unknown query", () => {
		expect(names("  ")).toEqual([]);
		expect(names("bondi beach")).toEqual([]);
	});

	it("keeps the order given among equal matches", () => {
		const nearest = byDistance(stations, named("Wiley Park")).map(
			({ station }) => station
		);
		expect(searchStations(nearest, "park")[0].name).toBe("Wiley Park");
	});
});

describe("distance", () => {
	it("ranks the station you're standing at first", () => {
		const [closest, next] = byDistance(stations, named("Central"));
		expect(closest.station.name).toBe("Central");
		expect(next.metres).toBeGreaterThan(300);
		expect(next.metres).toBeLessThan(2000);
	});

	it.each([
		[347, "350 m"],
		[996, "1.0 km"],
		[1234, "1.2 km"],
		[12_345, "12 km"],
	])("formats %i m as %s", (metres, expected) => {
		expect(formatDistance(metres)).toBe(expected);
	});
});

// These catch a regeneration that lets trackwork through or loses a line.
describe("generated station data", () => {
	it("has a known line for every station", () => {
		const known = new Set(lines.map((line) => line.id));
		for (const station of stations) {
			expect(station.lines.length).toBeGreaterThan(0);
			expect(station.lines.every((id) => known.has(id))).toBe(true);
		}
		expect(new Set(stations.map(({ id }) => id)).size).toBe(stations.length);
	});

	it("matches the network where it is easiest to check", () => {
		expect(onLine("T6")).toEqual([
			"Bankstown",
			"Berala",
			"Birrong",
			"Lidcombe",
			"Regents Park",
			"Yagoona",
		]);
		expect(onLine("T7")).toEqual(["Lidcombe", "Olympic Park"]);
		expect(named("Newtown").lines).toEqual(["T2", "T3"]);
		expect(named("Central").lines).toEqual([
			"M1",
			"T1",
			"T2",
			"T3",
			"T4",
			"T8",
			"T9",
		]);
	});
});
