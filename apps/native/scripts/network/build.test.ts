import { describe, expect, it } from "vitest";

import { NETWORK } from "../../data/network.gen";
import { STATION_DATA } from "../../data/stations.gen";
import type { NetworkPath, RailNetwork } from "../../lib/network";
import type { Line, StationData } from "../../lib/stations";
import { toVec } from "../../lib/track";
import { buildNetwork } from "./build";
import type { Track } from "./merge";

const LAT = -33.87;

const line = (id: string): Line => ({
	colour: "#000000",
	id,
	mode: "train",
	textColour: "#FFFFFF",
});

const station = (name: string, lon: number, ...lines: string[]) => ({
	id: name,
	lat: LAT,
	lines,
	lon,
	name,
});

/** Straight along the parallel, with an optional turn north at the end. */
const track = (id: string, from: number, to: number, north = 0): Track => ({
	line: id,
	points: [
		toVec({ lat: LAT, lon: from }),
		toVec({ lat: LAT, lon: to }),
		...(north ? [toVec({ lat: LAT + north, lon: to + 0.02 })] : []),
	],
});

/** The side a path runs on where each station calls. */
const sideAt = ({ points }: NetworkPath, metres: number): number => {
	let [east, north, side, along] = [0, 0, 0, 0];
	for (let i = 0; i < points.length; i += 3) {
		const leg = i === 0 ? 0 : Math.hypot(points[i], points[i + 1]);
		if (along + leg > metres) {
			break;
		}
		along += leg;
		east += points[i];
		north += points[i + 1];
		side += points[i + 2];
	}
	expect(Number.isFinite(east + north)).toBe(true);
	return side;
};

const sidesAt = (network: RailNetwork, id: string): number[][] =>
	network.stations
		.filter((s) => s.id === id)
		.flatMap(({ bundles }) =>
			bundles.map((bundle) =>
				bundle.map(
					({ at, facing, path }) => sideAt(network.paths[path], at) * facing
				)
			)
		);

describe("buildNetwork", () => {
	it("puts lines that share track side by side, and a lone line in the middle", () => {
		const data: StationData = {
			lines: [line("A"), line("B")],
			stations: [
				station("both", 151.05, "A", "B"),
				station("alone", 151.16, "A"),
			],
		};
		// B's own track is about 50 m north, as real platforms are.
		const b: Track = {
			line: "B",
			points: [151, 151.1].map((lon) => toVec({ lat: LAT + 0.0005, lon })),
		};

		const network = buildNetwork(data, [track("A", 151, 151.2), b]);

		expect(sidesAt(network, "both")[0].toSorted()).toEqual([-1, 1]);
		expect(sidesAt(network, "alone")).toEqual([[0]]);
	});

	it("agrees on sides when two lines are listed in opposite directions", () => {
		const data: StationData = {
			lines: [line("A"), line("B")],
			stations: [station("both", 151.05, "A", "B")],
		};
		const back = track("B", 151.1, 151);

		const network = buildNetwork(data, [track("A", 151, 151.1), back]);

		expect(sidesAt(network, "both")[0].toSorted()).toEqual([-1, 1]);
	});

	it("draws a trunk once when a line has two branches", () => {
		const data: StationData = {
			lines: [line("A")],
			stations: [station("trunk", 151.05, "A")],
		};

		const { paths } = buildNetwork(data, [
			track("A", 151, 151.1, 0.02),
			track("A", 151, 151.1, -0.02),
		]);
		const [whole, branch] = paths.map(({ draw }) => draw[1] - draw[0]);

		expect(paths).toHaveLength(2);
		expect(branch).toBeLessThan(whole / 2);
	});

	it("names a station its line never reaches", () => {
		const data: StationData = {
			lines: [line("A")],
			stations: [station("far away", 151.5, "A")],
		};

		expect(() => buildNetwork(data, [track("A", 151, 151.1)])).toThrow(
			"far away"
		);
	});
});

describe("the published network", () => {
	it("matches the published stations and their lines", () => {
		const served = NETWORK.stations.map(({ bundles, id }) => ({
			id,
			lines: bundles
				.flat()
				.map(({ path }) => NETWORK.paths[path].line)
				.sort(),
		}));

		expect(served).toEqual(
			STATION_DATA.stations.map(({ id, lines }) => ({ id, lines }))
		);
	});

	it("never puts two lines on the same side of a station", () => {
		for (const { id } of NETWORK.stations) {
			for (const sides of sidesAt(NETWORK, id)) {
				expect(new Set(sides).size, id).toBe(sides.length);
			}
		}
	});
});
