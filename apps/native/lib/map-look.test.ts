import { describe, expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import { isInMapArea, MAP_METRICS, MAP_PALETTES } from "./map-look";

const luminance = (hex: string): number => {
	const [red, green, blue] = [1, 3, 5].map((at) => {
		const share = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return share <= 0.040_45 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrast = (a: string, b: string): number => {
	const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (light + 0.05) / (dark + 0.05);
};

describe("map look", () => {
	it("keeps every line readable in dark mode", () => {
		const { halo, lines } = MAP_PALETTES.dark;
		for (const { id } of STATION_DATA.lines) {
			expect(contrast(lines[id], halo), id).toBeGreaterThan(3);
		}
	});

	it("keeps official line colours in light mode", () => {
		for (const { colour, id } of STATION_DATA.lines) {
			expect(MAP_PALETTES.light.lines[id]).toBe(colour);
		}
	});

	it("lists sizes in order of zoom", () => {
		const { dot, gap, line, names, ring } = MAP_METRICS;
		const zooms = [dot, gap, line, ring].map((stops) => stops.map(([z]) => z));
		for (const list of [...zooms, names.map(({ zoom }) => zoom)]) {
			expect(list).toEqual([...list].sort((a, b) => a - b));
		}
	});

	it("lets the map reach every station, but not another city", () => {
		expect(STATION_DATA.stations.filter((s) => !isInMapArea(s))).toEqual([]);
		expect(isInMapArea({ lat: -37.81, lon: 144.96 })).toBe(false);
	});
});
