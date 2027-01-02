import type { Ride } from "@pinfire/trips/journey";
import { ridesOf } from "@pinfire/trips/journey";
import { describe, expect, it } from "vitest";
import { lastOf } from "../last-of";
import type { NetworkPath } from "../network";
import { stationName, stationOf } from "../station-index";
import type { Vec } from "../track";
import { between, toVec } from "../track";
import { MORNINGS } from "./fixtures";
import { playbackNetwork } from "./overlay";

/** Merged lines run a little way from where a station really is. */
const STATION_METRES = 150;

interface Corner {
	along: number;
	point: Vec;
}

/** A path's points and how far along it each is, as the overlay reads them. */
const cornersOf = ({ points }: NetworkPath): Corner[] => {
	const corners: Corner[] = [];
	let [along, east, north] = [0, 0, 0];
	for (let i = 0; i < points.length; i += 3) {
		along += i === 0 ? 0 : Math.hypot(points[i], points[i + 1]);
		east += points[i];
		north += points[i + 1];
		corners.push({ along, point: [east, north] });
	}
	return corners;
};

const isAt = (path: NetworkPath, metres: number, station: string): boolean => {
	const { point } = cornersOf(path).reduce((a, b) =>
		Math.abs(b.along - metres) < Math.abs(a.along - metres) ? b : a
	);
	return between(point, toVec(stationOf(station))) < STATION_METRES;
};

/** Only a ride's own path is drawn from where it starts to where it ends. */
const isPathOf = ({ from, to }: Ride, path: NetworkPath): boolean =>
	isAt(path, path.draw[0], from) && isAt(path, path.draw[1], to);

// The overlay looks these up without checking, so a gap would crash the app.
describe.each(Object.entries(MORNINGS))("the map of %s", (_, morning) => {
	const { paths, stations } = playbackNetwork(morning);

	it("gives every path some length", () => {
		for (const path of paths) {
			const corners = cornersOf(path);

			expect(path.points.length % 3).toBe(0);
			expect(corners.length).toBeGreaterThanOrEqual(2);
			expect(lastOf(corners).along).toBeGreaterThan(0);
		}
	});

	it("gives every station a line, and a path that exists", () => {
		for (const { bundles, lines, name } of stations) {
			expect(lines, name).not.toHaveLength(0);
			expect(bundles, name).not.toHaveLength(0);
			for (const bundle of bundles) {
				expect(bundle, name).not.toHaveLength(0);
				for (const { path } of bundle) {
					expect(paths[path], name).toBeDefined();
				}
			}
		}
	});

	it("puts every station on the path of each ride that stops there", () => {
		const rides = ridesOf(morning.legs);
		const stops = new Set(
			rides.flatMap((ride) => ride.stops.map(({ station }) => station))
		);

		expect(stations).toHaveLength(stops.size);
		for (const station of stops) {
			const name = stationName(station);
			const calls = stations.find((s) => s.name === name)?.bundles.flat() ?? [];
			const stopping = rides.filter((ride) =>
				ride.stops.some((stop) => stop.station === station)
			);

			expect(calls, name).toHaveLength(stopping.length);
			for (const ride of stopping) {
				const own = calls.filter(
					({ at, path }) =>
						isPathOf(ride, paths[path]) && isAt(paths[path], at, station)
				);
				expect(own, `${name} on ${ride.line}`).toHaveLength(1);
			}
		}
	});
});
