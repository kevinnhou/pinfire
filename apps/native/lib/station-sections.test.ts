import { describe, expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import { MATCHES, sectionCells, stationChoices, TOP } from "./station-sections";
import type { Station } from "./stations";
import { byDistance } from "./stations";

const { stations } = STATION_DATA;
const nearestFirst = byDistance(stations, { lat: -33.883, lon: 151.207 });
const NEARBY = ["Central", "Museum", "Gadigal", "Town Hall", "Redfern"];
/** The latest first, which is the order they're offered in. */
const FAVOURITES = ["Hornsby", "Epping", "Jannali", "Wynyard", "Chatswood"];

const named = (name: string): Station => {
	const station = stations.find((other) => other.name === name);
	if (!station) {
		throw new Error(`No station called ${name}`);
	}
	return station;
};
const names = (list: readonly Station[]) => list.map(({ name }) => name);
const usedMost = (favourites: readonly string[]) => ({
	stops: favourites.map((name) => named(name).id).reverse(),
	trips: [],
});

/** Asks where to, with nothing typed, no location and no trips. */
const ask = (asked: Partial<Parameters<typeof stationChoices>[0]> = {}) => {
	const { sections, top, ...choices } = stationChoices({
		query: "",
		saved: usedMost([]),
		step: "to",
		topCount: 5,
		wantsNearby: false,
		...asked,
	});
	return {
		...choices,
		keys: sections.map(({ key }) => key),
		listed: sections.flatMap(({ data }) => data),
		top: names(top),
	};
};

it("lists every station from A to Z", () => {
	const { keys, letters, listed, top } = ask();
	expect(listed).toEqual(stations);
	expect(keys).toEqual([...letters]);
	expect(top).toEqual([]);
});

describe("what goes on top", () => {
	const saved = usedMost(FAVOURITES);

	it("is the stations they use most", () => {
		const { keys, letters, listed, top } = ask({ nearestFirst, saved });
		expect(top).toEqual(FAVOURITES);
		expect(keys).toEqual([TOP, ...letters]);
		expect(listed).toEqual(stations);
	});

	it("is what's nearby with fewer than five of those", () => {
		const four = usedMost(FAVOURITES.slice(0, 4));
		expect(ask({ nearestFirst, saved: four }).top).toEqual(NEARBY);
		expect(ask({ saved: four }).keys).not.toContain(TOP);
	});

	it("is what's nearby when they ask for it", () => {
		const wantsNearby = true;
		expect(ask({ nearestFirst, saved, wantsNearby }).top).toEqual(NEARBY);
		expect(ask({ saved, wantsNearby }).top).toEqual(FAVOURITES);
	});

	it("is what's nearby for where a trip starts", () => {
		expect(ask({ nearestFirst, saved, step: "from" }).top).toEqual(NEARBY);
		expect(ask({ saved, step: "from" }).top).toEqual(FAVOURITES);
	});
});

it("offers as many as there's room for", () => {
	const saved = usedMost(FAVOURITES);
	for (const step of ["from", "to"] as const) {
		const asked = { nearestFirst, saved, step, topCount: 3 };
		expect(ask(asked).top).toHaveLength(3);
	}
});

describe("the other end of the trip", () => {
	it("isn't listed, or found by typing", () => {
		const { id, name } = named("Central");
		const others = stations.filter((station) => station.id !== id);
		expect(ask({ except: id }).listed).toEqual(others);
		for (const location of [{}, { nearestFirst }]) {
			const found = ask({ ...location, except: id, query: name });
			expect(names(found.listed)).not.toContain(name);
		}
	});

	it("isn't nearby, and the next closest takes its place", () => {
		const { top } = ask({ except: named("Central").id, nearestFirst });
		expect(top).toHaveLength(5);
		expect(top.slice(0, 4)).toEqual(NEARBY.slice(1));
	});

	it("doesn't count towards the five they use most", () => {
		const except = named("Hornsby").id;
		const five = usedMost(FAVOURITES);
		expect(ask({ except, nearestFirst, saved: five }).top).toEqual(NEARBY);
		const six = usedMost([...FAVOURITES, "Redfern"]);
		expect(ask({ except, nearestFirst, saved: six }).top).toEqual([
			...FAVOURITES.slice(1),
			"Redfern",
		]);
	});

	it("takes its letter with it when it's the only one", () => {
		const { keys, letters } = ask({ except: named("Jannali").id });
		expect(ask().letters).toContain("J");
		expect(letters).not.toContain("J");
		expect(keys).toEqual([...letters]);
		expect(ask({ except: named("Allawah").id }).letters).toBe(ask().letters);
	});
});

describe("typing", () => {
	it("lists the closest match first", () => {
		const { keys, listed } = ask({ nearestFirst, query: "park" });
		expect(keys).toEqual([MATCHES]);
		expect(listed[0].name).toBe("Hurlstone Park");
		expect(ask({ query: "park" }).listed[0].name).toBe("Bardwell Park");
	});

	it("shows what's nearby when nothing matches, even with favourites", () => {
		const unmatched = { hasNoMatches: true, listed: [] };
		const asked = { query: "zzz", saved: usedMost(FAVOURITES) };
		expect(ask({ ...asked, nearestFirst })).toMatchObject({
			...unmatched,
			keys: [TOP],
			top: NEARBY,
		});
		expect(ask(asked)).toMatchObject({ ...unmatched, keys: [] });
	});

	it("only says nothing matches when that's so", () => {
		expect(ask().hasNoMatches).toBe(false);
		expect(ask({ query: "park" }).hasNoMatches).toBe(false);
	});

	it("keeps every letter to jump to", () => {
		for (const query of ["park", "zzz"]) {
			expect(ask({ query }).letters).toBe(ask().letters);
		}
	});

	it("takes more than a space", () => {
		expect(ask({ query: " " })).toEqual(ask());
		expect(ask({ query: " " }).isSearching).toBe(false);
		expect(ask({ query: "p" }).isSearching).toBe(true);
	});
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
