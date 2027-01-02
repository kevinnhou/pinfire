import type { Ride } from "@pinfire/trips/journey";
import { describe, expect, it } from "vitest";
import { STATION_DATA } from "../../data/stations.gen";
import { lastOf } from "../last-of";
import { between } from "../track";
import { MORNINGS } from "./fixtures";
import type { Route } from "./route";
import { RUN_ON_METRES, routeOf } from "./route";

const IDS = new Map(STATION_DATA.stations.map(({ id, name }) => [name, id]));

const findRoute = (mode: Ride["mode"], line: string, ...stations: string[]) =>
	routeOf({
		line,
		mode,
		stops: stations.map((name) => ({
			arrives: 0,
			departs: 0,
			station: IDS.get(name) ?? name,
		})),
	});

const route = (...service: Parameters<typeof findRoute>): Route => {
	const found = findRoute(...service);
	if (!found) {
		throw new Error("No track");
	}
	return found;
};

const rideMetres = ({ stops }: Route) => lastOf(stops) - stops[0];

/** The sharpest turn on the way, in degrees. */
const sharpestTurn = ({ points }: Route): number => {
	const headings = points
		.slice(1)
		.map(([east, north], i) =>
			Math.atan2(north - points[i][1], east - points[i][0])
		);
	const turns = headings.slice(1).map((heading, i) => {
		const turn = Math.abs(heading - headings[i]);
		return Math.min(turn, 2 * Math.PI - turn);
	});
	return (Math.max(...turns) * 180) / Math.PI;
};

describe("finding a train's track", () => {
	it("goes through stations the train doesn't stop at", () => {
		const fast = route("train", "T1", "Strathfield", "Redfern");
		const slow = route("train", "T1", "Strathfield", "Burwood", "Redfern");

		expect(rideMetres(fast) / rideMetres(slow)).toBeCloseTo(1, 2);
	});

	it("carries on past both ends", () => {
		const { points, spacing, stops } = route(
			"metro",
			"M1",
			"Chatswood",
			"Gadigal"
		);

		expect(stops[0]).toBeCloseTo(RUN_ON_METRES, 0);
		expect((points.length - 1) * spacing - lastOf(stops)).toBeCloseTo(
			RUN_ON_METRES,
			0
		);
	});

	it("carries on straight ahead where the line ends", () => {
		const { points, spacing, stops } = route(
			"train",
			"T4",
			"Woolooware",
			"Cronulla"
		);

		expect((points.length - 1) * spacing - lastOf(stops)).toBeCloseTo(
			RUN_ON_METRES,
			0
		);
	});

	it("carries on along other track where a line's own ends", () => {
		// Some lines end at Parramatta, but the track goes on to Westmead.
		const { points, stops } = route(
			"intercity",
			"BMT",
			"Parramatta",
			"Strathfield"
		);
		const real = route("train", "T1", "Westmead", "Parramatta");

		expect(stops[0]).toBeCloseTo(RUN_ON_METRES, 0);
		expect(
			Math.min(...real.points.map((point) => between(point, points[0])))
		).toBeLessThan(50);
	});

	it.each([
		["T1", "Marayong", "Blacktown"],
		["T2", "Merrylands", "Granville"],
		["T4", "Kirrawee", "Sutherland"],
		["T8", "International Airport", "Wolli Creek"],
		["T9", "Cheltenham", "Hornsby"],
	])("joins %s from %s to %s the short way", (line, from, to) => {
		const found = route("train", line, from, to);

		expect(rideMetres(found)).toBeLessThan(9000);
		expect(sharpestTurn(found)).toBeLessThan(90);
	});

	it("keeps trains off Metro track", () => {
		// By Metro track, through Chatswood, it's shorter.
		const found = route("intercity", "CCN", "Epping", "Central");
		const strathfield = route(
			"intercity",
			"CCN",
			"Epping",
			"Strathfield",
			"Central"
		);

		expect(rideMetres(found) / rideMetres(strathfield)).toBeCloseTo(1, 2);
	});

	it("crosses gently from one line's track to another's", () => {
		const found = route(
			"intercity",
			"BMT",
			"Parramatta",
			"Strathfield",
			"Central"
		);

		expect(sharpestTurn(found)).toBeLessThan(15);
	});

	it("connects every pair of stations on a line", () => {
		const apart = STATION_DATA.lines.flatMap(({ id: line, mode }) => {
			const served = STATION_DATA.stations.filter(({ lines }) =>
				lines.includes(line)
			);
			return served.flatMap((from, i) =>
				served
					.slice(i + 1)
					.filter((to) => !findRoute(mode, line, from.name, to.name))
					.map((to) => `${line} from ${from.name} to ${to.name}`)
			);
		});

		expect(apart).toEqual([]);
	});

	it("never doubles back on a ride", () => {
		for (const morning of Object.values(MORNINGS)) {
			for (const leg of morning.legs) {
				if (leg.mode !== "walk") {
					expect(sharpestTurn(leg.route), leg.line).toBeLessThan(90);
				}
			}
		}
	});

	it.each([
		["the line doesn't go there", ["Chatswood", "Hornsby"]],
		["the app doesn't know a station", ["Chatswood", "Newcastle"]],
		["it has one stop", ["Chatswood"]],
		["it has no stops", []],
	])("finds nothing when %s", (_, stations) => {
		expect(findRoute("metro", "M1", ...stations)).toBeUndefined();
	});
});
