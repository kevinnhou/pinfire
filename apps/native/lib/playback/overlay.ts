/** What the rail overlay draws under a playback: the rider's lines and stops. */

import type {
	MapMetrics,
	MapNetwork,
	MapPalette,
} from "@/modules/rail-overlay";
import { NETWORK } from "../../data/network.gen";
import { lastOf } from "../last-of";
import { MAP_METRICS, MAP_PALETTES } from "../map-look";
import { NETWORK_ORIGIN } from "../network";
import { stationName } from "../station-index";
import type { Vec } from "../track";
import { NAMES_ZOOM } from "./map-track";
import type { Morning } from "./morning";
import type { TracedMorning } from "./traced";

type Theme = keyof typeof MAP_PALETTES;

/**
 * The overlay draws lines in order of ID, so these put the rest of a line under
 * the part the rider takes.
 */
const REST = "a";
const taken = (line: string) => `b-${line}`;

/** Lines and stations are a little bigger than on the map of every line. */
export const PLAYBACK_METRICS: MapMetrics = {
	...MAP_METRICS,
	dot: [
		[10, 3.5],
		[12, 5],
		[13.5, 6.5],
		[15.5, 9],
	],
	line: [
		[10, 3.5],
		[12, 4.5],
		[13.5, 5.5],
		[15.5, 7],
	],
	nameFontSize: 13,
	// Where the rider gets on and off is always named, and other stops once
	// there's room. Close in, the playback names them clear of the trains.
	names: [
		{ clearOfDots: false, gapAcross: 6, gapDown: 2, minLines: 2, zoom: 9 },
		{ clearOfDots: true, gapAcross: 8, gapDown: 4, minLines: 1, zoom: 12 },
		{
			clearOfDots: true,
			gapAcross: 0,
			gapDown: 0,
			minLines: 9,
			zoom: NAMES_ZOOM,
		},
	],
	ring: [
		[10, 1.2],
		[12, 1.6],
		[13.5, 2],
		[15.5, 2.6],
	],
};

const GREYS: Record<Theme, { missed: string; rest: string }> = {
	dark: { missed: "#8a8a93", rest: "#5a5a62" },
	light: { missed: "#85858d", rest: "#b4b4bc" },
};

export const missedColour = (theme: Theme): string => GREYS[theme].missed;

/** Intercity lines have no colour on our map, so they're drawn in ink. */
export const lineColour = (line: string, theme: Theme): string =>
	MAP_PALETTES[theme].lines[line] ?? MAP_PALETTES[theme].name;

export const playbackPalette = (
	{ legs }: Pick<Morning, "legs">,
	theme: Theme
): MapPalette => {
	const { name, ...palette } = MAP_PALETTES[theme];
	return {
		...palette,
		// Stations the rider uses stand out from the ones they pass.
		hub: name,
		lines: {
			[REST]: GREYS[theme].rest,
			...Object.fromEntries(
				legs.flatMap((leg) =>
					leg.mode === "walk"
						? []
						: [[taken(leg.line), lineColour(leg.line, theme)]]
				)
			),
		},
		name,
	};
};

/** As a change from the last point, to a tenth of a metre. */
const toChanges = (points: readonly Vec[]): number[] => {
	let [east, north] = [0, 0];
	return points.flatMap((point) => {
		const step = [point[0] - east, point[1] - north].map(
			(metres) => Math.round(metres * 10) / 10
		);
		east += step[0];
		north += step[1];
		return [...step, 0];
	});
};

export const playbackNetwork = ({
	legs,
	missedInView,
}: Pick<TracedMorning, "legs" | "missedInView">): MapNetwork => {
	const rides = legs.filter((leg) => leg.mode !== "walk");
	const lines = new Set(rides.map(({ line }) => line));
	const rest = NETWORK.paths
		.filter(({ line }) => lines.has(line))
		.map((path) => ({ ...path, line: REST }));
	// Trains can come and go on track of a line the rider doesn't take.
	const tracks = [...rides, ...(missedInView ? [missedInView] : [])];
	const before = rest.length + tracks.length;

	const stations = new Map<string, MapNetwork["stations"][number]>();
	for (const [i, { line, route, stops }] of rides.entries()) {
		for (const [n, { station }] of stops.entries()) {
			const isUsed = n === 0 || n === stops.length - 1;
			const bundle = [
				{
					at: route.stops[n],
					facing: 1 as const,
					path: before + i,
				},
			];
			const known = stations.get(station);
			stations.set(station, {
				bundles: [...(known?.bundles ?? []), bundle],
				// Counts as a station with several lines, which the overlay makes
				// stand out.
				lines:
					isUsed || (known && known.lines.length > 1)
						? [taken(line), REST]
						: [taken(line)],
				name: stationName(station),
			});
		}
	}

	return {
		origin: NETWORK_ORIGIN,
		paths: [
			...rest,
			...tracks.map(({ route: { points, spacing } }) => ({
				draw: [0, (points.length - 1) * spacing] as [number, number],
				line: REST,
				points: toChanges(points),
			})),
			...rides.map(({ line, route }) => ({
				draw: [route.stops[0], lastOf(route.stops)] as [number, number],
				line: taken(line),
				points: toChanges(route.points),
			})),
		],
		stations: [...stations.values()],
	};
};
