export type Mode = "train" | "metro";

export interface Line {
	colour: string;
	id: string;
	mode: Mode;
	textColour: string;
}

export interface Position {
	lat: number;
	lon: number;
}

export interface Station extends Position {
	/** TfNSW stop ID, as Trip Planner uses it. */
	id: string;
	lines: string[];
	name: string;
}

/** One stretch of a line's track, as the timetable gives it. */
export interface LineShape {
	line: string;
	points: [lat: number, lon: number][];
}

export interface StationData {
	lines: Line[];
	stations: Station[];
}

export interface StationDistance {
	metres: number;
	station: Station;
}

const METRES_PER_DEGREE = 111_320;
const IGNORED = /['’.]/gu;
const SEPARATORS = /[^a-z0-9]+/u;
const SHORT_FORMS: Record<string, string> = {
	mount: "mt",
	mt: "mount",
	saint: "st",
	st: "saint",
};

const toWords = (text: string): string[] =>
	text.toLowerCase().replace(IGNORED, "").split(SEPARATORS).filter(Boolean);

/** Every word a rider might type for a station, including "Saint" for "St". */
const searchableWords = (name: string): string[] => {
	const words = toWords(name);
	// "Kuring-gai" can also be typed as one word.
	const joined = name
		.split(" ")
		.filter((word) => word.includes("-"))
		.flatMap((word) => toWords(word.replaceAll("-", "")));
	const shortForms = words.flatMap((word) => SHORT_FORMS[word] ?? []);
	return [...words, ...joined, ...shortForms];
};

/**
 * Stations where each typed word starts a word of the name. Names that start
 * with the whole query come first; otherwise the order given is kept.
 */
export const searchStations = (
	stations: readonly Station[],
	query: string
): Station[] => {
	const typed = toWords(query);
	if (typed.length === 0) {
		return [];
	}
	const phrase = typed.join(" ");
	const leading: Station[] = [];
	const later: Station[] = [];

	for (const station of stations) {
		const words = searchableWords(station.name);
		if (typed.every((part) => words.some((word) => word.startsWith(part)))) {
			const leads = toWords(station.name).join(" ").startsWith(phrase);
			(leads ? leading : later).push(station);
		}
	}

	return [...leading, ...later];
};

/** Straight-line distance. Flat-earth maths is plenty across one city. */
export const metresBetween = (from: Position, to: Position): number => {
	const east = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
	const north = to.lat - from.lat;
	return Math.hypot(east, north) * METRES_PER_DEGREE;
};

export const byDistance = (
	stations: readonly Station[],
	from: Position
): StationDistance[] =>
	stations
		.map((station) => ({ metres: metresBetween(from, station), station }))
		.sort((a, b) => a.metres - b.metres);

export const formatDistance = (metres: number): string => {
	const tens = Math.round(metres / 10) * 10;
	if (tens < 1000) {
		return `${tens} m`;
	}
	return `${(metres / 1000).toFixed(metres < 10_000 ? 1 : 0)} km`;
};
