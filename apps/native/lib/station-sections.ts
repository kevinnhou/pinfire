import { STATION_DATA } from "../data/stations.gen";
import type { Station, StationDistance } from "./stations";
import { searchStations } from "./stations";

/** Draws the nearest stations in its header, so it has no rows of its own. */
export const NEARBY = "nearby";
export const MATCHES = "matches";

export interface Section {
	data: Station[];
	/** `NEARBY`, `MATCHES` or a letter. */
	key: string;
}

/** One section per first letter. Expects stations already in name order. */
const byLetter = (stations: readonly Station[]): Section[] => {
	const sections: Section[] = [];
	for (const station of stations) {
		const [letter] = station.name;
		const last = sections.at(-1);
		if (last?.key === letter) {
			last.data.push(station);
		} else {
			sections.push({ data: [station], key: letter });
		}
	}
	return sections;
};

const A_TO_Z = byLetter(STATION_DATA.stations);
export const LETTERS = A_TO_Z.map(({ key }) => key);

/**
 * Every station from A to Z, or the ones that match what's typed. Nearby goes
 * on top of A to Z once it's known, and stands in when nothing matches.
 */
export const stationSections = (
	query: string,
	nearestFirst: readonly StationDistance[] | undefined
): Section[] => {
	const nearby = nearestFirst ? [{ data: [], key: NEARBY }] : [];
	if (!query.trim()) {
		return [...nearby, ...A_TO_Z];
	}
	// Searching in distance order puts the closest of equal matches first.
	const stations =
		nearestFirst?.map(({ station }) => station) ?? STATION_DATA.stations;
	const matches = searchStations(stations, query);
	return matches.length > 0 ? [{ data: matches, key: MATCHES }] : nearby;
};

interface Cell {
	length: number;
	offset: number;
}

/**
 * Where everything a SectionList counts sits: each section's header, its rows,
 * then its (empty) footer. Lets the list jump to a section it hasn't drawn.
 */
export const sectionCells = (
	sections: readonly Section[],
	headerHeight: (key: string) => number,
	rowHeight: number
): Cell[] => {
	const cells: Cell[] = [];
	let offset = 0;
	const add = (length: number) => {
		cells.push({ length, offset });
		offset += length;
	};
	for (const { data, key } of sections) {
		add(headerHeight(key));
		for (const _ of data) {
			add(rowHeight);
		}
		add(0);
	}
	return cells;
};
