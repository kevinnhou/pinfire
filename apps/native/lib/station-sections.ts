import { STATION_DATA } from "../data/stations.gen";
import { stationOf } from "./station-index";
import type { Station, StationDistance } from "./stations";
import { searchStations } from "./stations";
import type { Saved } from "./trips";
import { popularStops } from "./trips";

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

const topSection = (top: readonly Station[]): Section[] =>
	top.length > 0 ? [{ data: [], key: TOP }] : [];

interface Asked {
	/** The other end of the trip, which can't be this one too. A TfNSW stop ID. */
	except?: string;
	/** Every station, the closest first. Missing without a location. */
	nearestFirst?: readonly StationDistance[];
	/** What's typed. */
	query: string;
	saved: Pick<Saved, "stops" | "trips">;
	/** The end of the trip they're picking. */
	step: "from" | "to";
	/** How many to offer first. */
	topCount: number;
	/** They asked for what's nearby, even if they have favourites. */
	wantsNearby: boolean;
}

interface Choices {
	/** Something's typed, and no station matches it. */
	hasNoMatches: boolean;
	isSearching: boolean;
	/**
	 * The letters there are to jump to. In one string, so the same letters are
	 * always the same value, and nothing disturbs the rail under a finger.
	 */
	letters: string;
	sections: Section[];
	/** The ones to offer first, for the `TOP` section to draw. */
	top: Station[];
}

/**
 * Every station from A to Z with the ones to offer first on top, or the ones that
 * match what's typed. What's nearby stands in when nothing matches.
 */
export const stationChoices = ({
	except,
	nearestFirst,
	query,
	saved,
	step,
	topCount,
	wantsNearby,
}: Asked): Choices => {
	const canPick = ({ id }: Station) => id !== except;
	const stations = STATION_DATA.stations.filter(canPick);
	const closest = nearestFirst?.map(({ station }) => station).filter(canPick);

	const nearby = closest?.slice(0, topCount) ?? [];
	const popular = popularStops(saved, topCount, except).map(stationOf);
	const aToZ = byLetter(stations);
	const letters = aToZ.map(({ key }) => key).join("");
	if (!query.trim()) {
		// A trip most likely starts from around here.
		const isNearbyFirst = step === "from" || wantsNearby;
		const [first, second] = isNearbyFirst
			? [nearby, popular]
			: [popular, nearby];
		const top = first.length > 0 ? first : second;
		return {
			hasNoMatches: false,
			isSearching: false,
			letters,
			sections: [...topSection(top), ...aToZ],
			top,
		};
	}

	// Searching in distance order puts the closest of equal matches first.
	const matches = searchStations(closest ?? stations, query);
	const hasNoMatches = matches.length === 0;
	return {
		hasNoMatches,
		isSearching: true,
		letters,
		sections: hasNoMatches
			? topSection(nearby)
			: [{ data: matches, key: MATCHES }],
		top: nearby,
	};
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
