/// <reference types="node" />
/**
 * Rebuilds `data/stations.gen.ts` and `data/shapes.gen.ts` from Transport for
 * NSW timetables.
 * Run with `bun run generate:stations`, then review the diff.
 *
 * Needs `unzip`, and an API key in `TFNSW_API_KEY` or
 * `~/.config/pinfire/tfnsw-api-key`.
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

import { STATION_DATA as LAST_DATA } from "../data/stations.gen";
import type { Line, LineShape, Mode, Station } from "../lib/stations";
import { applyLineOverrides, isRegularService, toDateKey } from "./line-rule";
import type { Point, ShapeUse } from "./shapes";
import { coveringShapes, simplify, trimToStations } from "./shapes";
import { writeStationFiles } from "./station-output";

const API = "https://api.transport.nsw.gov.au";
const FEEDS = [
	{
		agency: "SydneyTrains",
		mode: "train",
		path: "/v1/gtfs/schedule/sydneytrains",
	},
	{ agency: "SMNW", mode: "metro", path: "/v2/gtfs/schedule/metro" },
] as const satisfies readonly { agency: string; mode: Mode; path: string }[];

const WINDOW_DAYS = 28;
/** Small enough to follow the track when zoomed to a few streets. */
const SHAPE_TOLERANCE_METRES = 12;
const DAY_MS = 86_400_000;
const WEEKDAYS = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
];
const outputDirectory = fileURLToPath(new URL("../data/", import.meta.url));

const CSV_FIELD = /(?:^|,)(?:"(?<quoted>(?:[^"]|"")*)"|(?<bare>[^,]*))/gu;
const STATION_SUFFIX = / Station$/u;

type Row = Record<string, string>;
/** station ID → line ID → date → calls */
type Calls = Map<string, Map<string, Map<string, number>>>;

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

const collect = async (zip: string, name: string): Promise<Row[]> => {
	const table: Row[] = [];
	for await (const row of readTable(zip, name)) {
		table.push(row);
	}
	return table;
};

const parseDate = (key: string): Date =>
	new Date(
		Date.UTC(
			Number(key.slice(0, 4)),
			Number(key.slice(4, 6)) - 1,
			Number(key.slice(6, 8))
		)
	);

const datesFrom = (start: Date): Date[] =>
	Array.from(
		{ length: WINDOW_DAYS },
		(_, i) => new Date(start.getTime() + i * DAY_MS)
	);

/** service ID → the dates in the window it runs on */
const serviceDates = async (
	zip: string,
	window: readonly Date[]
): Promise<Map<string, Set<string>>> => {
	const services = new Map<string, Set<string>>();
	for (const row of await collect(zip, "calendar.txt")) {
		const dates = window.filter((date) => {
			const key = toDateKey(date);
			return (
				key >= row.start_date &&
				key <= row.end_date &&
				row[WEEKDAYS[date.getUTCDay()]] === "1"
			);
		});
		services.set(row.service_id, new Set(dates.map(toDateKey)));
	}

	if (!listEntries(zip).includes("calendar_dates.txt")) {
		return services;
	}
	const inWindow = new Set(window.map(toDateKey));
	for (const row of await collect(zip, "calendar_dates.txt")) {
		const dates = services.get(row.service_id) ?? new Set<string>();
		if (row.exception_type === "2") {
			dates.delete(row.date);
		} else if (inWindow.has(row.date)) {
			dates.add(row.date);
		}
		services.set(row.service_id, dates);
	}
	return services;
};

const addCall = (
	calls: Calls,
	station: string,
	line: string,
	dates: ReadonlySet<string>
): void => {
	const byLine = calls.get(station) ?? new Map();
	calls.set(station, byLine);
	const byDate = byLine.get(line) ?? new Map();
	byLine.set(line, byDate);
	for (const date of dates) {
		byDate.set(date, (byDate.get(date) ?? 0) + 1);
	}
};

const readFeed = async (
	zip: string,
	{ agency, mode }: (typeof FEEDS)[number],
	window: readonly Date[]
) => {
	const lines = new Map<string, Line>();
	const lineByRoute = new Map<string, string>();
	for (const route of await collect(zip, "routes.txt")) {
		const id = route.route_short_name;
		// Out-of-service and non-revenue routes have no line number.
		if (route.agency_id !== agency || !id) {
			continue;
		}
		lineByRoute.set(route.route_id, id);
		lines.set(id, {
			colour: `#${route.route_color}`,
			id,
			mode,
			textColour: `#${route.route_text_color}`,
		});
	}

	const services = await serviceDates(zip, window);
	const trips = new Map<
		string,
		{ line: string; dates: Set<string>; shape: string }
	>();
	for (const trip of await collect(zip, "trips.txt")) {
		const line = lineByRoute.get(trip.route_id);
		const dates = services.get(trip.service_id);
		if (line && dates?.size) {
			trips.set(trip.trip_id, { dates, line, shape: trip.shape_id });
		}
	}

	const stops = new Map(
		(await collect(zip, "stops.txt")).map((stop) => [stop.stop_id, stop])
	);
	const calls: Calls = new Map();
	const shapes = new Map<
		string,
		ShapeUse & { line: string; stations: Set<string> }
	>();
	const counted = new Set<string>();
	for await (const call of readTable(zip, "stop_times.txt")) {
		const trip = trips.get(call.trip_id);
		const passesThrough =
			call.pickup_type === "1" && call.drop_off_type === "1";
		if (trip && !passesThrough) {
			const station = stops.get(call.stop_id)?.parent_station || call.stop_id;
			addCall(calls, station, trip.line, trip.dates);

			const shape = shapes.get(trip.shape) ?? {
				id: trip.shape,
				line: trip.line,
				stations: new Set<string>(),
				trips: 0,
			};
			shapes.set(trip.shape, shape);
			shape.stations.add(station);
			if (!counted.has(call.trip_id)) {
				counted.add(call.trip_id);
				shape.trips += trip.dates.size;
			}
		}
	}

	return { calls, lines, shapes: [...shapes.values()], stops };
};

/** The drawn track for each line of one feed. */
const lineShapes = async (
	zip: string,
	{ lines, shapes }: Awaited<ReturnType<typeof readFeed>>,
	stations: readonly Station[]
): Promise<LineShape[]> => {
	const chosen = new Map<string, string>();
	for (const line of lines.keys()) {
		const served = new Set(
			stations.filter((s) => s.lines.includes(line)).map((s) => s.id)
		);
		const candidates = shapes.filter((shape) => shape.line === line);
		for (const id of coveringShapes(candidates, served)) {
			chosen.set(id, line);
		}
	}

	const points = new Map<string, { order: number; point: Point }[]>();
	for await (const row of readTable(zip, "shapes.txt")) {
		if (chosen.has(row.shape_id)) {
			const shape = points.get(row.shape_id) ?? [];
			points.set(row.shape_id, shape);
			shape.push({
				order: Number(row.shape_pt_sequence),
				point: [Number(row.shape_pt_lat), Number(row.shape_pt_lon)],
			});
		}
	}

	return [...chosen].map(([id, line]) => {
		const track = points.get(id);
		if (!track) {
			throw new Error(`No geometry for shape ${id} on ${line}`);
		}
		const ordered = track
			.sort((a, b) => a.order - b.order)
			.map(({ point }) => point);
		const trimmed = trimToStations(
			ordered,
			stations.filter((s) => s.lines.includes(line))
		);
		return {
			line,
			points: simplify(trimmed, SHAPE_TOLERANCE_METRES).map<Point>(
				([lat, lon]) => [Number(lat.toFixed(5)), Number(lon.toFixed(5))]
			),
		};
	});
};

const readKey = async (): Promise<string> =>
	process.env.TFNSW_API_KEY ??
	(
		await readFile(join(homedir(), ".config/pinfire/tfnsw-api-key"), "utf8")
	).trim();

const download = async (path: string, key: string, file: string) => {
	const response = await fetch(`${API}${path}`, {
		headers: { Authorization: `apikey ${key}` },
	});
	if (!response.ok) {
		throw new Error(`${path} returned ${response.status}`);
	}
	await writeFile(file, Buffer.from(await response.arrayBuffer()));
};

const firstDate = async (zip: string): Promise<Date> => {
	const starts = (await collect(zip, "calendar.txt")).map(
		(row) => row.start_date
	);
	return parseDate(starts.sort()[0]);
};

const generate = async (directory: string): Promise<void> => {
	const key = await readKey();
	const zips = await Promise.all(
		FEEDS.map(async (feed) => {
			const zip = join(directory, `${feed.mode}.zip`);
			await download(feed.path, key, zip);
			return { feed, zip };
		})
	);

	// The train timetable only looks a month ahead, so it sets the window.
	const window = datesFrom(await firstDate(zips[0].zip));
	const feeds = await Promise.all(
		zips.map(({ feed, zip }) => readFeed(zip, feed, window))
	);

	const stations = new Map<string, Station>();
	const lines: Line[] = [];
	const unserved: string[] = [];
	for (const feed of feeds) {
		lines.push(...feed.lines.values());
		for (const [id, byLine] of feed.calls) {
			const stop = feed.stops.get(id);
			if (!stop) {
				throw new Error(`No stop for station ${id}`);
			}
			const served = [...byLine]
				.filter(([, byDate]) => isRegularService(byDate, window))
				.map(([line]) => line);
			const name = stop.stop_name.replace(STATION_SUFFIX, "");
			if (served.length === 0) {
				unserved.push(name);
				continue;
			}
			const station = stations.get(id) ?? {
				id,
				lat: Number(Number(stop.stop_lat).toFixed(5)),
				lines: [],
				lon: Number(Number(stop.stop_lon).toFixed(5)),
				name,
			};
			station.lines.push(...served);
			stations.set(id, station);
		}
	}

	// A station must never drop out of search without anyone noticing.
	if (unserved.length > 0) {
		throw new Error(`No regular line at: ${unserved.join(", ")}`);
	}

	applyLineOverrides(stations);

	// A station shut for a month of works has no trains to be found by.
	const removed = LAST_DATA.stations.filter(({ id }) => !stations.has(id));
	if (removed.length > 0 && !process.argv.includes("--allow-removals")) {
		const names = removed.map(({ name }) => name).join(", ");
		throw new Error(`Missing since the last list: ${names}`);
	}

	const sortedLines = lines.sort((a, b) => a.id.localeCompare(b.id));
	const sortedStations = [...stations.values()]
		.map((station) => ({ ...station, lines: station.lines.sort() }))
		.sort((a, b) => a.name.localeCompare(b.name, "en"));
	const tracks = (
		await Promise.all(
			zips.map(({ zip }, i) => lineShapes(zip, feeds[i], sortedStations))
		)
	)
		.flat()
		.sort((a, b) => a.line.localeCompare(b.line));
	await writeStationFiles(
		directory,
		outputDirectory,
		{
			lines: sortedLines,
			stations: sortedStations,
		},
		tracks
	);
	console.info(
		`${stations.size} stations, ${lines.length} lines, ${tracks.length} tracks`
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
