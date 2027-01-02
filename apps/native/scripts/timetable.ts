/** Works out stations, lines and track from the rows of TfNSW's timetables. */

import type { Line, Mode, Station, StationData } from "../lib/stations";
import type { Vec } from "../lib/track";
import { toVec } from "../lib/track";
import { applyLineOverrides, isRegularService, toDateKey } from "./line-rule";
import type { Track } from "./network/merge";
import type { ShapeUse } from "./shapes";
import { coveringShapes, trimToStations } from "./shapes";

export type Row = Record<string, string>;

/** One feed's tables, as GTFS names them. */
export interface Timetable {
	/** Whose routes to keep. */
	agency: string;
	calendar: readonly Row[];
	calendarDates: readonly Row[];
	mode: Mode;
	routes: readonly Row[];
	shapes: AsyncIterable<Row> | Iterable<Row>;
	stops: readonly Row[];
	/** Over a million rows for trains, so it's read as it comes. */
	stopTimes: AsyncIterable<Row> | Iterable<Row>;
	trips: readonly Row[];
}

const WINDOW_DAYS = 28;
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
const STATION_SUFFIX = / Station$/u;

/** station ID → line ID → date → calls */
type Calls = Map<string, Map<string, Map<string, number>>>;

const parseDate = (key: string): Date =>
	new Date(
		Date.UTC(
			Number(key.slice(0, 4)),
			Number(key.slice(4, 6)) - 1,
			Number(key.slice(6, 8))
		)
	);

const windowOf = ({ calendar }: Timetable): Date[] => {
	const [first] = calendar.map((row) => row.start_date).sort();
	const start = parseDate(first).getTime();
	return Array.from(
		{ length: WINDOW_DAYS },
		(_, i) => new Date(start + i * DAY_MS)
	);
};

/** service ID → the dates in the window it runs on */
export const serviceDates = (
	{ calendar, calendarDates }: Pick<Timetable, "calendar" | "calendarDates">,
	window: readonly Date[]
): Map<string, Set<string>> => {
	const services = new Map<string, Set<string>>();
	for (const row of calendar) {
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

	const inWindow = new Set(window.map(toDateKey));
	for (const row of calendarDates) {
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

const readCalls = async (timetable: Timetable, window: readonly Date[]) => {
	const { agency, mode } = timetable;
	const lines = new Map<string, Line>();
	const lineByRoute = new Map<string, string>();
	for (const route of timetable.routes) {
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

	const services = serviceDates(timetable, window);
	const trips = new Map<
		string,
		{ line: string; dates: Set<string>; shape: string }
	>();
	for (const trip of timetable.trips) {
		const line = lineByRoute.get(trip.route_id);
		const dates = services.get(trip.service_id);
		if (line && dates?.size) {
			trips.set(trip.trip_id, { dates, line, shape: trip.shape_id });
		}
	}

	const stops = new Map(timetable.stops.map((stop) => [stop.stop_id, stop]));
	const calls: Calls = new Map();
	const shapes = new Map<
		string,
		ShapeUse & { line: string; stations: Set<string> }
	>();
	const counted = new Set<string>();
	for await (const call of timetable.stopTimes) {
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

type Service = Awaited<ReturnType<typeof readCalls>>;

/** Every station, with the lines that regularly call there. */
const regularStations = (
	services: readonly Service[],
	window: readonly Date[]
): Map<string, Station> => {
	const stations = new Map<string, Station>();
	const unserved: string[] = [];
	for (const { calls, stops } of services) {
		for (const [id, byLine] of calls) {
			const stop = stops.get(id);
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
	return stations;
};

/** The full track for each line of one feed. */
const lineTracks = async (
	{ shapes: rows }: Timetable,
	{ lines, shapes }: Service,
	stations: readonly Station[]
): Promise<Track[]> => {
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

	const points = new Map<string, { order: number; point: Vec }[]>();
	for await (const row of rows) {
		if (chosen.has(row.shape_id)) {
			const shape = points.get(row.shape_id) ?? [];
			points.set(row.shape_id, shape);
			shape.push({
				order: Number(row.shape_pt_sequence),
				point: toVec({
					lat: Number(row.shape_pt_lat),
					lon: Number(row.shape_pt_lon),
				}),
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
		return {
			line,
			points: trimToStations(
				ordered,
				stations.filter((s) => s.lines.includes(line)).map(toVec)
			),
		};
	});
};

/**
 * The stations and lines to publish, with each line's track. The first
 * timetable sets the weeks they're judged on.
 *
 * @param expected stations that can't go missing, such as those in the last list
 */
export const buildStations = async (
	timetables: readonly Timetable[],
	expected: readonly Station[]
): Promise<{ data: StationData; tracks: Track[] }> => {
	const window = windowOf(timetables[0]);
	const services = await Promise.all(
		timetables.map((timetable) => readCalls(timetable, window))
	);
	const found = regularStations(services, window);

	// A station shut for a month of works has no trains to be found by.
	const missing = expected.filter(({ id }) => !found.has(id));
	if (missing.length > 0) {
		const names = missing.map(({ name }) => name).join(", ");
		throw new Error(`Missing since the last list: ${names}`);
	}

	const lines = services
		.flatMap((service) => [...service.lines.values()])
		.sort((a, b) => a.id.localeCompare(b.id));
	const stations = [...found.values()]
		.map((station) => ({ ...station, lines: station.lines.sort() }))
		.sort((a, b) => a.name.localeCompare(b.name, "en"));
	const tracks = await Promise.all(
		timetables.map((timetable, i) =>
			lineTracks(timetable, services[i], stations)
		)
	);
	return {
		data: { lines, stations },
		tracks: tracks.flat().sort((a, b) => a.line.localeCompare(b.line)),
	};
};
