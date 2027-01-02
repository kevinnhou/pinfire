/** Finds the track a train runs along, from the stations it stops at. */

import type { Ride } from "@pinfire/trips/journey";
import { NETWORK } from "../../data/network.gen";
import { STATION_DATA } from "../../data/stations.gen";
import { lastOf } from "../last-of";
import type { NetworkPath } from "../network";
import type { Vec } from "../track";
import { between, resample } from "../track";

export interface Route {
	/** Every `SAMPLE_METRES` or so. Runs on past both ends of the ride. */
	points: Vec[];
	/** Metres between points. */
	spacing: number;
	/** Where the ride's stops are, in metres from the first point. */
	stops: number[];
}

interface Path {
	/** Metres from the start, for each point. */
	along: number[];
	points: Vec[];
}

/** A station on a path, in metres along it. */
interface Call {
	at: number;
	station: string;
}

/** From one station to the next on a path, in metres along it. */
interface Hop {
	from: number;
	path: number;
	/** Where it goes, as a TfNSW stop ID. */
	station: string;
	to: number;
}

/** How far trains are drawn before the rider gets on, and after they get off. */
export const RUN_ON_METRES = 1800;
/** Track of another line only wins if it's this much shorter. */
const OTHER_LINE_COST = 1.15;
/** How far apart two lines can be at the same station. */
const STATION_METRES = 150;
/** How far either side of a change of track it takes to cross over. */
const CROSSOVER_METRES = 150;
/** Far enough back along a track to tell which way it points. */
const HEADING_METRES = 50;
/** Trains only carry on to other track if it bends less than this, in radians. */
const SHARPEST_TURN = Math.PI / 4;

const readPath = ({ points }: NetworkPath): Path => {
	const path: Path = { along: [], points: [] };
	let [east, north, metres] = [0, 0, 0];
	for (let i = 0; i < points.length; i += 3) {
		east += points[i];
		north += points[i + 1];
		metres += i === 0 ? 0 : Math.hypot(points[i], points[i + 1]);
		path.along.push(metres);
		path.points.push([east, north]);
	}
	return path;
};

const PATHS = NETWORK.paths.map(readPath);
const LINES = new Map(
	STATION_DATA.stations.map(({ id, lines }) => [id, lines])
);

const pointAt = ({ along, points }: Path, metres: number): Vec => {
	const next = along.findIndex((at) => at >= metres);
	if (next <= 0) {
		return next === 0 ? points[0] : lastOf(points);
	}
	const share = (metres - along[next - 1]) / (along[next] - along[next - 1]);
	const [a, b] = [points[next - 1], points[next]];
	return [a[0] + share * (b[0] - a[0]), a[1] + share * (b[1] - a[1])];
};

/**
 * Every place a path passes close to a point, in metres along it. A loop can
 * pass the same station twice.
 */
const passes = ({ along, points }: Path, [east, north]: Vec): number[] => {
	const found: number[] = [];
	let closest = { at: 0, metres: Number.POSITIVE_INFINITY };
	for (const [i, [endEast, endNorth]] of points.entries()) {
		const [startEast, startNorth] = points[Math.max(0, i - 1)];
		const start = along[Math.max(0, i - 1)];
		const length = along[i] - start;
		const ahead =
			(east - startEast) * (endEast - startEast) +
			(north - startNorth) * (endNorth - startNorth);
		const share = Math.max(0, Math.min(1, ahead / (length * length || 1)));
		const metres = Math.hypot(
			startEast + share * (endEast - startEast) - east,
			startNorth + share * (endNorth - startNorth) - north
		);
		if (metres < closest.metres && metres < STATION_METRES) {
			closest = { at: start + share * length, metres };
		}
		const isPast = metres >= STATION_METRES || i === points.length - 1;
		if (isPast && closest.metres < STATION_METRES) {
			found.push(closest.at);
			closest = { at: 0, metres: Number.POSITIVE_INFINITY };
		}
	}
	return found;
};

/**
 * Every station of a line that's on one of its paths. Where two paths meet, the
 * network only marks the station on one of them.
 */
const callsOn = (path: number): Call[] =>
	NETWORK.stations.flatMap(({ bundles, id }) => {
		const marked = bundles.flat().filter((call) => call.path === path);
		const [[mark]] = bundles;
		const isOnLine = LINES.get(id)?.includes(NETWORK.paths[path].line);
		const near = isOnLine
			? passes(PATHS[path], pointAt(PATHS[mark.path], mark.at))
			: [];
		const unmarked = near.filter((at) =>
			marked.every((call) => Math.abs(call.at - at) > 2 * STATION_METRES)
		);
		return [...marked.map(({ at }) => at), ...unmarked].map((at) => ({
			at,
			station: id,
		}));
	});

const findHops = (): Map<string, Hop[]> => {
	const hops = new Map<string, Hop[]>();
	const add = (from: Call, to: Call, path: number) =>
		hops.set(from.station, [
			...(hops.get(from.station) ?? []),
			{ from: from.at, path, station: to.station, to: to.at },
		]);
	for (const path of PATHS.keys()) {
		const calls = callsOn(path).sort((a, b) => a.at - b.at);
		for (const [i, next] of calls.slice(1).entries()) {
			add(calls[i], next, path);
			add(next, calls[i], path);
		}
	}
	return hops;
};

let knownHops: Map<string, Hop[]> | undefined;

/** Slow the first time, so it waits until there's a train to draw. */
const hopsFrom = (station: string): Hop[] => {
	knownHops ??= findHops();
	return knownHops.get(station) ?? [];
};

const METRO_LINES = new Set(
	STATION_DATA.lines.filter(({ mode }) => mode === "metro").map(({ id }) => id)
);

type Service = Pick<Ride, "line" | "mode">;

/** How much a service wants to use a line's track. Less is better. */
const costPerMetre = (track: string, { line, mode }: Service): number => {
	if (METRO_LINES.has(track) !== (mode === "metro")) {
		return Number.POSITIVE_INFINITY;
	}
	return track === line ? 1 : OTHER_LINE_COST;
};

/**
 * The shortest way between two stations, along the service's line if it can.
 * Empty if there's no track.
 */
const hopsBetween = (from: string, to: string, service: Service): Hop[] => {
	const ways = new Map([[from, { cost: 0, hops: [] as Hop[], station: from }]]);
	const waiting = new Set(ways.values());
	while (waiting.size > 0) {
		const way = [...waiting].reduce((a, b) => (b.cost < a.cost ? b : a));
		if (way.station === to) {
			return way.hops;
		}
		waiting.delete(way);
		for (const hop of hopsFrom(way.station)) {
			const metres = Math.abs(hop.to - hop.from);
			const track = NETWORK.paths[hop.path].line;
			const cost = way.cost + metres * costPerMetre(track, service);
			const known = ways.get(hop.station);
			if (cost < (known?.cost ?? Number.POSITIVE_INFINITY)) {
				const next = {
					cost,
					hops: [...way.hops, hop],
					station: hop.station,
				};
				if (known) {
					waiting.delete(known);
				}
				ways.set(hop.station, next);
				waiting.add(next);
			}
		}
	}
	return [];
};

/** Part of a path, backwards if it starts further along than it ends. */
const stretch = (path: Path, from: number, to: number): Vec[] => {
	const [low, high] = [Math.min(from, to), Math.max(from, to)];
	const inside = path.points.filter(
		(_, i) => path.along[i] > low && path.along[i] < high
	);
	const points = [pointAt(path, low), ...inside, pointAt(path, high)];
	return from > to ? points.reverse() : points;
};

/**
 * Follows a hop on from some track. Lines mark the same station in slightly
 * different places, so a train changes over where they're closest. Otherwise it
 * would step backwards.
 */
const followed = (
	points: readonly Vec[],
	{ from, path, to }: Hop,
	isChange: boolean
): Vec[] => {
	const track = PATHS[path];
	const places = isChange ? passes(track, lastOf(points)) : [];
	const start = places.reduce(
		(a, b) => (Math.abs(b - from) < Math.abs(a - from) ? b : a),
		places[0] ?? from
	);
	const next = stretch(track, start, to);
	return points.length > 0 ? [...points, ...next.slice(1)] : next;
};

/** The start of some track, up to a length. */
const cutTo = (points: readonly Vec[], length: number): Vec[] => {
	let left = length;
	for (const [i, point] of points.slice(1).entries()) {
		const step = between(points[i], point);
		if (step >= left) {
			const share = left / (step || 1);
			const [east, north] = points[i];
			return [
				...points.slice(0, i + 1),
				[east + share * (point[0] - east), north + share * (point[1] - north)],
			];
		}
		left -= step;
	}
	return [...points];
};

const lengthOf = (points: readonly Vec[]): number =>
	points.slice(1).reduce((sum, point, i) => sum + between(points[i], point), 0);

/** Which way track points where it ends, in radians. */
const headingOf = (points: readonly Vec[]): number => {
	const last = lastOf(points);
	const back =
		points.findLast((point) => between(point, last) > HEADING_METRES) ??
		points[0];
	return Math.atan2(last[1] - back[1], last[0] - back[0]);
};

/** The next hop for a train that carries on, along the same path if it can. */
const hopAfter = (
	points: readonly Vec[],
	{ from, path, station, to }: Hop,
	service: Service
): Hop | undefined => {
	const heading = headingOf(points);
	let best: { hop: Hop; turn: number } | undefined;
	for (const hop of hopsFrom(station)) {
		if (hop.path === path && hop.from === to && hop.to !== from) {
			return hop;
		}
		const ahead = hop.from + Math.sign(hop.to - hop.from) * HEADING_METRES * 4;
		const away = headingOf(stretch(PATHS[hop.path], hop.from, ahead)) - heading;
		const turn = Math.abs(Math.atan2(Math.sin(away), Math.cos(away)));
		const canUse = Number.isFinite(
			costPerMetre(NETWORK.paths[hop.path].line, service)
		);
		if (canUse && turn < (best?.turn ?? SHARPEST_TURN)) {
			best = { hop, turn };
		}
	}
	return best?.hop;
};

/** Carries track on past its last hop, then straight ahead if it all ends. */
const ranOn = (
	points: readonly Vec[],
	last: Hop,
	service: Service
): { changes: number[]; points: Vec[] } => {
	const whole = lengthOf(points) + RUN_ON_METRES;
	const changes: number[] = [];
	let further = [...points];
	let before = last;
	let length = lengthOf(further);
	while (length < whole) {
		const hop = hopAfter(further, before, service);
		if (!hop) {
			const heading = headingOf(further);
			const [east, north] = lastOf(further);
			const missing = whole - length;
			further.push([
				east + Math.cos(heading) * missing,
				north + Math.sin(heading) * missing,
			]);
			break;
		}
		const isChange = hop.path !== before.path;
		if (isChange) {
			changes.push(length);
		}
		further = followed(further, hop, isChange);
		before = hop;
		length = lengthOf(further);
	}
	return { changes, points: cutTo(further, whole) };
};

/**
 * Crosses over gently wherever the track changes, as real trains do. Nearer to
 * a change, each point is averaged with more of the track around it.
 */
const crossedOver = (
	points: readonly Vec[],
	spacing: number,
	changes: readonly number[]
): Vec[] =>
	points.map((point, i) => {
		const away = Math.min(...changes.map((at) => Math.abs(at - i * spacing)));
		const reach = Math.floor((CROSSOVER_METRES - away) / spacing);
		if (reach < 1) {
			return point;
		}
		const around = points.slice(i - reach, i + reach + 1);
		const average = (axis: 0 | 1) =>
			around.reduce((sum, near) => sum + near[axis], 0) / around.length;
		return [average(0), average(1)];
	});

/** Nothing if it has too few stops, or there's no track between two of them. */
export const routeOf = ({
	stops,
	...service
}: Service & Pick<Ride, "stops">): Route | undefined => {
	const legs = stops
		.slice(1)
		.map(({ station }, i) => hopsBetween(stops[i].station, station, service));
	const hops = legs.flat();
	if (hops.length === 0 || legs.some((leg) => leg.length === 0)) {
		return;
	}

	let points: Vec[] = [];
	let before: Hop | undefined;
	const metres = [0];
	const changes: number[] = [];
	for (const leg of legs) {
		for (const hop of leg) {
			const isChange = before !== undefined && before.path !== hop.path;
			if (isChange) {
				changes.push(lengthOf(points));
			}
			points = followed(points, hop, isChange);
			before = hop;
		}
		metres.push(lengthOf(points));
	}

	const onward = ranOn(points, lastOf(hops), service);
	const [{ from, to, ...first }] = hops;
	const backwards = { ...first, from: to, station: stops[0].station, to: from };
	const whole = ranOn([...onward.points].reverse(), backwards, service);
	const length = lengthOf(whole.points);
	const lead = length - lengthOf(onward.points);
	const sampled = resample(whole.points.reverse());
	const spacing = length / (sampled.length - 1);
	return {
		points: crossedOver(sampled, spacing, [
			...[...changes, ...onward.changes].map((at) => lead + at),
			...whole.changes.map((at) => length - at),
		]),
		spacing,
		stops: metres.map((at) => lead + at),
	};
};
