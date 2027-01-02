import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { StationData } from "../lib/stations";
import { toVec } from "../lib/track";
import type { Track } from "./network/merge";
import { writeStationFiles } from "./station-output";

const data: StationData = {
	lines: [
		{ id: "T7", colour: "#6F818E", mode: "train", textColour: "#FFFFFF" },
	],
	stations: [
		{ id: "1", lat: -33.85, lon: 151.07, lines: ["T7"], name: "Olympic Park" },
		{ id: "2", lat: -33.86, lon: 151.04, lines: ["T7"], name: "Lidcombe" },
	],
};
const track: Track = {
	line: "T7",
	points: data.stations.map(toVec),
};

let output: string;
let scratch: string;
let stations: string;
let network: string;

beforeEach(async () => {
	output = await mkdtemp(join(tmpdir(), "pinfire-output-"));
	scratch = join(output, "staging");
	stations = join(output, "stations.gen.ts");
	network = join(output, "network.gen.ts");
	await mkdir(scratch);
	await writeFile(stations, "old stations");
	await writeFile(network, "old network");
});

afterEach(async () => {
	await rm(output, { recursive: true, force: true });
});

it("replaces both files after checking the tracks", async () => {
	await writeStationFiles(scratch, output, data, [track]);
	expect(await readFile(stations, "utf8")).toContain(
		JSON.stringify(data.stations[0])
	);
	expect(await readFile(network, "utf8")).toContain('"line":"T7"');
});

it("rejects a track that misses a listed station before replacing either file", async () => {
	const loop = { ...track, points: [track.points[0], track.points[0]] };
	await expect(
		writeStationFiles(scratch, output, data, [loop])
	).rejects.toThrow("Lidcombe");
	expect(await readFile(stations, "utf8")).toBe("old stations");
	expect(await readFile(network, "utf8")).toBe("old network");
});

it("rejects a stray endpoint even when the track serves both stations", async () => {
	const stray: Track = {
		...track,
		points: [...track.points, toVec({ lat: -33.89, lon: 151.03 })],
	};
	await expect(
		writeStationFiles(scratch, output, data, [stray])
	).rejects.toThrow("ends away");
	expect(await readFile(stations, "utf8")).toBe("old stations");
	expect(await readFile(network, "utf8")).toBe("old network");
});

it("keeps the previous pair when staging the second file fails", async () => {
	await mkdir(join(scratch, "network.gen.ts"));
	await expect(
		writeStationFiles(scratch, output, data, [track])
	).rejects.toThrow();
	expect(await readFile(stations, "utf8")).toBe("old stations");
	expect(await readFile(network, "utf8")).toBe("old network");
});

it("restores the previous stations if the second rename fails", async () => {
	await rm(network);
	await mkdir(network);
	await expect(
		writeStationFiles(scratch, output, data, [track])
	).rejects.toThrow();
	expect(await readFile(stations, "utf8")).toBe("old stations");
});
