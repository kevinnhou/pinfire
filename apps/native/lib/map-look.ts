/** How the rail network looks on the map, and how that changes with zoom. */

import type {
	CameraArea,
	MapMetrics,
	MapPalette,
} from "@/modules/rail-overlay";
import { STATION_DATA } from "../data/stations.gen";
import type { Position } from "./stations";

export const MAP_METRICS: MapMetrics = {
	dot: [
		[9.5, 2.2],
		[11, 3],
		[12.5, 4],
		[14, 5.5],
		[16, 8],
	],
	gap: [
		[11, 0],
		[13, 0.5],
		[14.5, 1],
		[16, 1.5],
	],
	levelStep: 0.125,
	line: [
		[9.5, 1.6],
		[11, 2.2],
		[12.5, 3],
		[14, 4],
		[16, 5.5],
	],
	lingerSeconds: 0.2,
	maxZoom: 18,
	minZoom: 9,
	nameFontSize: 11,
	nameMaxFontSize: 17,
	names: [
		{ clearOfDots: false, gapAcross: 14, gapDown: 8, minLines: 3, zoom: 9 },
		{ clearOfDots: true, gapAcross: 8, gapDown: 4, minLines: 2, zoom: 12 },
		{ clearOfDots: true, gapAcross: 3, gapDown: 1, minLines: 1, zoom: 13 },
	],
	ring: [
		[9.5, 0.8],
		[11, 1],
		[12.5, 1.4],
		[14, 2],
		[16, 2.5],
	],
	switchSeconds: 0.06,
};

const LINE_COLOURS = Object.fromEntries(
	STATION_DATA.lines.map((line) => [line.id, line.colour])
);

export const MAP_PALETTES: Record<"dark" | "light", MapPalette> = {
	dark: {
		halo: "#1b1d20",
		hub: "#1c1c1e",
		inside: "#ffffff",
		// The official T4 and T6 are too dark to read on a dark map.
		lines: { ...LINE_COLOURS, T4: "#2f7fc4", T6: "#a8613f" },
		name: "#f3f3f3",
	},
	light: {
		halo: "#f1efe9",
		hub: "#1c1c1e",
		inside: "#ffffff",
		lines: LINE_COLOURS,
		name: "#1c1c1e",
	},
};

/** Every station, with some room around them. */
export const MAP_AREA: CameraArea = {
	latitude: -33.87,
	latitudeDelta: 0.75,
	longitude: 151,
	longitudeDelta: 0.85,
};

/** How far the camera sits from the ground, in metres. */
export const MAP_ZOOM_RANGE = {
	maxCenterCoordinateDistance: 300_000,
	minCenterCoordinateDistance: 1000,
};

export const isInMapArea = ({ lat, lon }: Position): boolean =>
	Math.abs(lat - MAP_AREA.latitude) <= MAP_AREA.latitudeDelta / 2 &&
	Math.abs(lon - MAP_AREA.longitude) <= MAP_AREA.longitudeDelta / 2;
