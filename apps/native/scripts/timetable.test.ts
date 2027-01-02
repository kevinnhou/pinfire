import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Station } from "../lib/stations";
import { toVec } from "../lib/track";
import type { Row, Timetable } from "./timetable";
import { buildStations, serviceDates } from "./timetable";

const WEEKDAYS: Row = {
	end_date: "20270131",
	friday: "1",
	monday: "1",
	saturday: "0",
	service_id: "weekdays",
	start_date: "20270104",
	sunday: "0",
	thursday: "1",
	tuesday: "1",
	wednesday: "1",
};

const platform = (station: string, lon: number): Row[] => [
	{
		parent_station: "",
		stop_id: station,
		stop_lat: "-33.9",
		stop_lon: `${lon}`,
		stop_name: `${station} Station`,
	},
	{ parent_station: station, stop_id: `${station} platform` },
];

/** Ten trains a day on one line. A bracketed station is one they only pass. */
const service = (line: string, ...stations: string[]) => {
	const trips = Array.from({ length: 10 }, (_, i) => ({
		route_id: `${line} route`,
		service_id: "weekdays",
		shape_id: `${line} shape`,
		trip_id: `${line} ${i}`,
	}));
	return {
		routes: [
			{
				agency_id: "SydneyTrains",
				route_color: "F99D1C",
				route_id: `${line} route`,
				route_short_name: line,
				route_text_color: "FFFFFF",
			},
		],
		shapes: ["151.01", "151.02", "151.03"].map((lon, i) => ({
			shape_id: `${line} shape`,
			shape_pt_lat: "-33.9",
			shape_pt_lon: lon,
			shape_pt_sequence: `${i}`,
		})),
		stopTimes: trips.flatMap(({ trip_id }) =>
			stations.map((station) => {
				const isPassed = station.startsWith("(");
				const name = isPassed ? station.slice(1, -1) : station;
				return {
					drop_off_type: isPassed ? "1" : "0",
					pickup_type: isPassed ? "1" : "0",
					stop_id: `${name} platform`,
					trip_id,
				};
			})
		),
		trips,
	};
};

const timetable = (...services: ReturnType<typeof service>[]) => ({
	agency: "SydneyTrains",
	calendar: [WEEKDAYS],
	calendarDates: [],
	mode: "train" as const,
	routes: services.flatMap(({ routes }) => routes),
	shapes: services.flatMap(({ shapes }) => shapes),
	stops: [
		...platform("Ashfield", 151.01),
		...platform("Burwood", 151.02),
		...platform("Croydon", 151.03),
	],
	stopTimes: services.flatMap(({ stopTimes }) => stopTimes),
	trips: services.flatMap(({ trips }) => trips),
});

const linesAt = async (...timetables: Timetable[]) => {
	const { data } = await buildStations(timetables, []);
	return Object.fromEntries(data.stations.map((s) => [s.name, s.lines]));
};

describe("serviceDates", () => {
	const week = Array.from(
		{ length: 7 },
		(_, i) => new Date(Date.UTC(2027, 0, 4 + i))
	);
	const except = (
		date: string,
		exception_type: string,
		service_id: string
	) => ({
		date,
		exception_type,
		service_id,
	});

	it("leaves out days the calendar cancels and adds its extra ones", () => {
		const dates = serviceDates(
			{
				calendar: [WEEKDAYS],
				calendarDates: [
					except("20270105", "2", "weekdays"),
					except("20270109", "1", "weekdays"),
				],
			},
			week
		);

		expect([...(dates.get("weekdays") ?? [])]).toEqual([
			"20270104",
			"20270106",
			"20270107",
			"20270108",
			"20270109",
		]);
	});

	it("finds a service that only has extra days, and only those in the window", () => {
		const dates = serviceDates(
			{
				calendar: [],
				calendarDates: [
					except("20270110", "1", "event"),
					except("20270111", "1", "event"),
				],
			},
			week
		);

		expect(dates).toEqual(new Map([["event", new Set(["20270110"])]]));
	});
});

describe("buildStations", () => {
	beforeEach(() => {
		// The hand fixes are for real stations, so each says it isn't needed.
		vi.spyOn(console, "warn").mockReturnValue();
	});

	it("gives each station its lines, and each line its track", async () => {
		const { data, tracks } = await buildStations(
			[
				timetable(
					service("T2", "Ashfield", "Burwood", "Croydon"),
					service("T1", "Ashfield", "Croydon")
				),
			],
			[]
		);

		expect(data.lines.map(({ id }) => id)).toEqual(["T1", "T2"]);
		expect(data.stations).toEqual([
			{
				id: "Ashfield",
				lat: -33.9,
				lines: ["T1", "T2"],
				lon: 151.01,
				name: "Ashfield",
			},
			{
				id: "Burwood",
				lat: -33.9,
				lines: ["T2"],
				lon: 151.02,
				name: "Burwood",
			},
			{
				id: "Croydon",
				lat: -33.9,
				lines: ["T1", "T2"],
				lon: 151.03,
				name: "Croydon",
			},
		]);
		expect(tracks.map(({ line, points }) => [line, points.length])).toEqual([
			["T1", 3],
			["T2", 3],
		]);
	});

	it("doesn't count a station that trains only pass", async () => {
		const fast = service("T1", "Ashfield", "(Burwood)", "Croydon");
		const slow = service("T2", "Ashfield", "Burwood", "Croydon");

		expect(await linesAt(timetable(fast, slow))).toEqual({
			Ashfield: ["T1", "T2"],
			Burwood: ["T2"],
			Croydon: ["T1", "T2"],
		});
		expect(await linesAt(timetable(fast))).toEqual({
			Ashfield: ["T1"],
			Croydon: ["T1"],
		});
	});

	it("joins a station that's in two timetables", async () => {
		const trains = timetable(service("T1", "Ashfield", "Croydon"));
		const metro = {
			...timetable(service("M1", "Ashfield", "Burwood")),
			mode: "metro" as const,
		};
		const { data } = await buildStations([trains, metro], []);

		expect(data.lines.map(({ id, mode }) => [id, mode])).toEqual([
			["M1", "metro"],
			["T1", "train"],
		]);
		expect(await linesAt(trains, metro)).toEqual({
			Ashfield: ["M1", "T1"],
			Burwood: ["M1"],
			Croydon: ["T1"],
		});
	});

	it("judges every timetable on the weeks the first one starts with", async () => {
		const trains = timetable(service("T1", "Ashfield", "Croydon"));
		const ended = {
			...timetable(service("M1", "Ashfield", "Burwood")),
			calendar: [{ ...WEEKDAYS, end_date: "20270103", start_date: "20261201" }],
		};

		expect(await linesAt(trains, ended)).toEqual({
			Ashfield: ["T1"],
			Croydon: ["T1"],
		});
	});

	it("only counts numbered routes, and only the operator's own", async () => {
		const trains = timetable(
			service("T1", "Ashfield", "Croydon"),
			service("T2", "Ashfield", "Burwood", "Croydon"),
			service("T3", "Ashfield", "Burwood", "Croydon")
		);
		const [own, unnumbered, other] = trains.routes;
		const routes = [
			own,
			{ ...unnumbered, route_short_name: "" },
			{ ...other, agency_id: "SomeoneElse" },
		];

		const { data } = await buildStations([{ ...trains, routes }], []);

		expect(data.lines.map(({ id }) => id)).toEqual(["T1"]);
		expect(data.stations.map(({ lines, name }) => [name, lines])).toEqual([
			["Ashfield", ["T1"]],
			["Croydon", ["T1"]],
		]);
	});

	it("leaves out a line that only looks regular", async () => {
		const olympicPark = "212710";
		const trains = {
			...timetable(
				service("T1", "Ashfield", olympicPark),
				service("T7", "Ashfield", olympicPark)
			),
			stops: [
				...platform("Ashfield", 151.01),
				...platform(olympicPark, 151.02),
			],
		};

		expect(await linesAt(trains)).toEqual({
			[olympicPark]: ["T7"],
			Ashfield: ["T1", "T7"],
		});
	});

	it("puts track in order, and cuts it off at the last stations", async () => {
		const trains = timetable(service("T1", "Ashfield", "Croydon"));
		const order = ["151.03", "150.95", "151.02", "151.09", "151.01"];
		const shapes = order.map((lon) => ({
			...trains.shapes[0],
			shape_pt_lon: lon,
			shape_pt_sequence: `${Number(lon) * 100}`,
		}));
		const { tracks } = await buildStations([{ ...trains, shapes }], []);

		expect(tracks.map(({ points }) => points)).toEqual([
			[151.01, 151.02, 151.03].map((lon) => toVec({ lat: -33.9, lon })),
		]);
	});

	it("counts a station where trains only set down", async () => {
		const trains = timetable(service("T1", "Ashfield", "Croydon"));
		const setDown = trains.stopTimes.map((call) => ({
			...call,
			pickup_type: "1",
		}));

		expect(await linesAt({ ...trains, stopTimes: setDown })).toEqual({
			Ashfield: ["T1"],
			Croydon: ["T1"],
		});
	});

	it("stops if a station's trains are cancelled most days", async () => {
		const cancelled = Array.from({ length: 15 }, (_, i) => ({
			date: `202701${String(i + 4).padStart(2, "0")}`,
			exception_type: "2",
			service_id: "weekdays",
		}));
		const trains = timetable(service("T1", "Ashfield", "Croydon"));

		await expect(
			buildStations([{ ...trains, calendarDates: cancelled }], [])
		).rejects.toThrow("No regular line at: Ashfield, Croydon");
	});

	it("stops and names a station that was in the last list", async () => {
		const last: Station[] = ["Ashfield", "Burwood"].map((name) => ({
			id: name,
			lat: -33.9,
			lines: ["T1"],
			lon: 151,
			name,
		}));
		const trains = timetable(service("T1", "Ashfield", "(Burwood)", "Croydon"));

		await expect(buildStations([trains], last)).rejects.toThrow(
			"Missing since the last list: Burwood"
		);
	});
});
