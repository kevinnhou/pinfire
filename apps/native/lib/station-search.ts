import { STATION_DATA } from "../data/stations.gen";
import type { Station, StationDistance } from "./stations";
import { searchStations } from "./stations";

/** Shown under "No stations found". */
const FALLBACK_COUNT = 5;

export type Order = "nearest" | "name";

export interface Section {
	data: Station[];
	key: string;
	letter?: string;
}

/** One section per first letter. Expects stations already in name order. */
const byLetter = (stations: Station[]): Section[] => {
	const sections: Section[] = [];
	for (const station of stations) {
		const [letter] = station.name;
		const last = sections.at(-1);
		if (last?.key === letter) {
			last.data.push(station);
		} else {
			sections.push({ data: [station], key: letter, letter });
		}
	}
	return sections;
};

export const A_TO_Z = byLetter(STATION_DATA.stations);
export const LETTERS = A_TO_Z.map(({ key }) => key);

/**
 * Typing: the matches, or the closest stations if there are none. Otherwise all
 * stations, nearest first or by name.
 */
export const stationList = (
	query: string,
	order: Order,
	ranked: StationDistance[] | undefined
): { order: Order | "search"; sections: Section[] } => {
	const nearestFirst = ranked?.map(({ station }) => station);
	if (query.trim()) {
		// Searching in distance order makes the closest of equal matches come first.
		const matches = searchStations(
			nearestFirst ?? STATION_DATA.stations,
			query
		);
		const section =
			matches.length > 0
				? { data: matches, key: "matches" }
				: {
						data: nearestFirst?.slice(0, FALLBACK_COUNT) ?? [],
						key: "fallback",
					};
		return { order: "search", sections: [section] };
	}
	if (order === "nearest" && nearestFirst) {
		return {
			order: "nearest",
			sections: [{ data: nearestFirst, key: "nearest" }],
		};
	}
	return { order: "name", sections: A_TO_Z };
};
