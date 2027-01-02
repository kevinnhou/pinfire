/// <reference types="node" />
/**
 * Rebuilds `data/stations.gen.ts` and `data/network.gen.ts` from Transport for
 * NSW timetables.
 * Run with `bun run generate:stations`, then review the diff.
 *
 * Needs `unzip`, and an API key in `TFNSW_API_KEY` or
 * `~/.config/pinfire/tfnsw-api-key`.
 *
 * To see what a change to these scripts does by itself, rebuild from the same
 * timetables before and after it. `--from <folder>` uses the `train.zip` and
 * `metro.zip` there, with no key or download.
 *
 * Stops if a station in the last list would be dropped. Once you know it has
 * closed, pass `--allow-removals`.
 */
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { STATION_DATA as LAST_DATA } from "../data/stations.gen";
import { writeStationFiles } from "./station-output";
import type { Row, Timetable } from "./timetable";
import { buildStations } from "./timetable";

const API = "https://api.transport.nsw.gov.au";
/** Trains first: their timetable only looks a month ahead, so it sets the window. */
const FEEDS = [
	{
		agency: "SydneyTrains",
		mode: "train",
		path: "/v1/gtfs/schedule/sydneytrains",
	},
	{ agency: "SMNW", mode: "metro", path: "/v2/gtfs/schedule/metro" },
] as const;
type Feed = (typeof FEEDS)[number];

const outputDirectory = fileURLToPath(new URL("../data/", import.meta.url));

const CSV_FIELD = /(?:^|,)(?:"(?<quoted>(?:[^"]|"")*)"|(?<bare>[^,]*))/gu;

const { values: options } = parseArgs({
	options: {
		"allow-removals": { type: "boolean" },
		from: { type: "string" },
	},
});

const parseCsvLine = (line: string): string[] => {
	const fields: string[] = [];
	for (const { groups } of line.matchAll(CSV_FIELD)) {
		const quoted = groups?.quoted?.replaceAll('""', '"');
		fields.push(quoted ?? groups?.bare ?? "");
	}
	return fields;
};

const listEntries = (zip: string): string[] =>
	spawnSync("unzip", ["-Z1", zip], { encoding: "utf8" }).stdout.split("\n");

async function* readTable(zip: string, name: string): AsyncGenerator<Row> {
	const child = spawn("unzip", ["-p", zip, name], {
		stdio: ["ignore", "pipe", "inherit"],
	});
	const closed = once(child, "close");
	let header: string[] | undefined;
	for await (const line of createInterface({ input: child.stdout })) {
		if (header) {
			const fields = parseCsvLine(line);
			yield Object.fromEntries(header.map((key, i) => [key, fields[i] ?? ""]));
		} else {
			header = parseCsvLine(line.replace("\uFEFF", ""));
		}
	}
	const [code] = await closed;
	if (code !== 0) {
		throw new Error(`unzip failed on ${name} with code ${code}`);
	}
}

const readTimetable = async (
	zip: string,
	{ agency, mode }: Feed
): Promise<Timetable> => {
	const collect = (name: string) => Array.fromAsync(readTable(zip, name));
	return {
		agency,
		calendar: await collect("calendar.txt"),
		calendarDates: listEntries(zip).includes("calendar_dates.txt")
			? await collect("calendar_dates.txt")
			: [],
		mode,
		routes: await collect("routes.txt"),
		shapes: readTable(zip, "shapes.txt"),
		stops: await collect("stops.txt"),
		stopTimes: readTable(zip, "stop_times.txt"),
		trips: await collect("trips.txt"),
	};
};

const readKey = async (): Promise<string> =>
	process.env.TFNSW_API_KEY ??
	(
		await readFile(join(homedir(), ".config/pinfire/tfnsw-api-key"), "utf8")
	).trim();

const zipIn = (folder: string, { mode }: Feed): string =>
	join(folder, `${mode}.zip`);

const download = async (folder: string): Promise<void> => {
	const key = await readKey();
	await Promise.all(
		FEEDS.map(async (feed) => {
			const response = await fetch(`${API}${feed.path}`, {
				headers: { Authorization: `apikey ${key}` },
			});
			if (!response.ok) {
				throw new Error(`${feed.path} returned ${response.status}`);
			}
			await writeFile(
				zipIn(folder, feed),
				Buffer.from(await response.arrayBuffer())
			);
		})
	);
};

const generate = async (directory: string): Promise<void> => {
	if (options.from === undefined) {
		await download(directory);
	}
	const folder = options.from ?? directory;
	const timetables = await Promise.all(
		FEEDS.map((feed) => readTimetable(zipIn(folder, feed), feed))
	);
	const { data, tracks } = await buildStations(
		timetables,
		options["allow-removals"] ? [] : LAST_DATA.stations
	);
	await writeStationFiles(directory, outputDirectory, data, tracks);
	console.info(
		`${data.stations.length} stations, ${data.lines.length} lines, ${tracks.length} tracks`
	);
};

// Renames need the checkout and staging directory on the same filesystem.
// Use the home volume by default. TMPDIR can point to another checkout volume.
const scratch = await mkdtemp(
	join(process.env.TMPDIR ?? homedir(), ".pinfire-gtfs-")
);
try {
	await generate(scratch);
} finally {
	await rm(scratch, { force: true, recursive: true });
}
