import { STATION_DATA } from "../data/stations.gen";
import type { Station, StationDistance } from "./stations";
import { searchStations } from "./stations";

/** The ones to offer first. Drawn in its header, so it has no rows of its own. */
export const TOP = "top";
export const MATCHES = "matches";

export interface Section {
	data: Station[];
	/** `TOP`, `MATCHES` or a letter. */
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

/** Every station from A to Z but one, by its TfNSW stop ID. */
const lettersWithout = (except?: string): Section[] =>
	except
		? byLetter(STATION_DATA.stations.filter(({ id }) => id !== except))
		: A_TO_Z;

/** The letters there are to jump to. */
export const lettersOf = (except?: string): string[] =>
	lettersWithout(except).map(({ key }) => key);

interface Choices {
	/** A station to leave out, by its TfNSW stop ID. */
	except?: string;
	/** Whether there are any to offer first. */
	hasTop: boolean;
	nearestFirst?: readonly StationDistance[];
}

/**
 * Every station from A to Z, or the ones that match what's typed. The ones to
 * offer first go on top of A to Z, and stand in when nothing matches.
 */
export const stationSections = (
	query: string,
	{ except, hasTop, nearestFirst }: Choices
): Section[] => {
	const top = hasTop ? [{ data: [], key: TOP }] : [];
	if (!query.trim()) {
		return [...top, ...lettersWithout(except)];
	}
	// Searching in distance order puts the closest of equal matches first.
	const stations =
		nearestFirst?.map(({ station }) => station) ?? STATION_DATA.stations;
	const matches = searchStations(stations, query).filter(
		({ id }) => id !== except
	);
	return matches.length > 0 ? [{ data: matches, key: MATCHES }] : top;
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
