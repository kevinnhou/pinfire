/** What's written beside a trip on the map, and where it fits. */

import { clockTime } from "../clock";
import { ridesOf } from "../journey";
import { lastOf } from "../last-of";
import { textWidth } from "../name-size";
import type { Spot } from "../playback/map-space";
import { toSpot } from "../playback/map-space";
import { stationName, stationOf } from "../playback/stations";
import type { TracedRide } from "../playback/traced";
import { toVec } from "../track";
import type { Projection, Window } from "./map-view";
import type { Option } from "./plan";
import { changeWords, platformName } from "./words";

export interface RouteLabel {
	at: Spot;
	/** Under the time. */
	lines: string[];
	time: string;
}

export interface PlacedLabel extends RouteLabel {
	height: number;
	/** Whether its words end beside the station, rather than start there. */
	isBefore: boolean;
	key: string;
	width: number;
	x: number;
	y: number;
}

export const LABEL_SIZES = {
	line: { font: 16, height: 20 },
	time: { font: 24, height: 27 },
};
/** From a station to the words beside it. */
const BESIDE = 16;
/** Around the dot for the rider, which is often right by their station. */
const RIDER = { near: 36, room: 18 };
/** Kept between a label and the edge of the screen. */
const EDGE = 12;
/** One point in this many is enough to tell where a line runs. */
const THINNED = 16;

export const stationSpot = (id: string): Spot => toSpot(toVec(stationOf(id)));

/** Where the rider's part of each train's track runs. */
export const routeSpots = (rides: readonly TracedRide[]): Spot[] =>
	rides.flatMap(({ route: { points, spacing, stops } }) => {
		const [from, to] = [stops[0], lastOf(stops)].map((at) =>
			Math.round(at / spacing)
		);
		return points
			.slice(from, to + 1)
			.filter((_, i) => i % THINNED === 0 || i === to - from)
			.map(toSpot);
	});

/**
 * Where the rider gets on, changes, gets off and walks to, in that order, with
 * what missing a tight change means. `tracks` has the way each ride goes, which may
 * come from another train on the same route.
 */
export const routeLabels = (
	journey: Option,
	tracks: readonly TracedRide[]
): RouteLabel[] => {
	const spotAt = ({ route: { points, spacing } }: TracedRide, at: number) =>
		toSpot(points[Math.round(at / spacing)]);
	const rides = ridesOf(journey.legs);
	const end = lastOf(journey.legs);
	const track = lastOf(tracks);
	return [
		...rides.map((ride, index) => ({
			at: spotAt(tracks[index], tracks[index].route.stops[0]),
			lines: [
				`${stationName(ride.from)}, ${platformName(ride)}`,
				...(index > 0 ? changeWords(journey, ride.from) : []),
			],
			time: clockTime(ride.departs),
		})),
		{
			at: spotAt(track, lastOf(track.route.stops)),
			lines: [stationName(lastOf(rides).to)],
			time: clockTime(lastOf(rides).arrives),
		},
		...(end.mode === "walk"
			? [
					{
						at: stationSpot(end.to),
						lines: [stationName(end.to)],
						time: clockTime(end.arrives),
					},
				]
			: []),
	];
};

interface Box {
	height: number;
	width: number;
	x: number;
	y: number;
}

const overlap = (a: Box, b: Box) =>
	a.x < b.x + b.width &&
	b.x < a.x + a.width &&
	a.y < b.y + b.height &&
	b.y < a.y + a.height;

/** What makes a place worse: covering the line, another label or an edge. */
const COSTS = { label: 1000, line: 1, off: 100 };
/** How much of a label sits above its station, in the order to try. */
const SHARES_ABOVE = [0.5, 0.85, 0.15, 1.1, -0.1];

/** How far a box goes past the clear part of the screen. */
const pastEdges = (
	{ height, width, x, y }: Box,
	{ bottom, top, width: right }: Window
): number =>
	Math.max(0, EDGE - x) +
	Math.max(0, x + width + EDGE - right) +
	Math.max(0, top - y) +
	Math.max(0, y + height - bottom);

const isInView = ({ x, y }: Box, { bottom, top, width }: Window): boolean =>
	x >= 0 && x <= width && y >= top && y <= bottom;

/** Every place beside a station that a label could go. */
const placesFor = (
	{ lines, time }: RouteLabel,
	{ x, y }: Box,
	rider?: Box
): (Box & { isBefore: boolean })[] => {
	const height =
		LABEL_SIZES.time.height + lines.length * LABEL_SIZES.line.height;
	const width = Math.max(
		textWidth(time) * LABEL_SIZES.time.font,
		...lines.map((words) => textWidth(words) * LABEL_SIZES.line.font)
	);
	const isByRider = rider && Math.hypot(rider.x - x, rider.y - y) < RIDER.near;
	const past = isByRider ? rider.x - x : 0;
	const before = Math.max(BESIDE, isByRider ? RIDER.room - past : 0);
	const after = Math.max(BESIDE, isByRider ? RIDER.room + past : 0);
	return [false, true].flatMap((isBefore) =>
		SHARES_ABOVE.map((share) => ({
			height,
			isBefore,
			width,
			x: isBefore ? x - before - width : x + after,
			y: y - height * share,
		}))
	);
};

/**
 * Puts each label beside its station, where it covers the least of the route and
 * the other labels. Changes come last, and are left out if there's no room. So
 * is any station the rider has moved out of view. Beside a station the `rider` is
 * at, they leave room for the dot.
 */
export const placeLabels = (
	labels: readonly RouteLabel[],
	route: readonly Spot[],
	projection: Projection,
	window: Window,
	rider?: Spot
): PlacedLabel[] => {
	const onScreen = ([x, y]: Spot): Box => ({
		height: 0,
		width: 0,
		x: x * projection.scale + projection.x,
		y: y * projection.scale + projection.y,
	});
	const line = route.map(onScreen);
	const placed: PlacedLabel[] = [];
	const costOf = (box: Box) => {
		const past = pastEdges(box, window);
		return (
			COSTS.line * line.filter((spot) => overlap(box, spot)).length +
			COSTS.label * placed.filter((other) => overlap(box, other)).length +
			(past > 0 ? COSTS.off + past : 0)
		);
	};

	const numbered = labels.map((label, index) => ({ index, label }));
	const ends = [numbered[0], lastOf(numbered)];
	for (const { index, label } of [...ends, ...numbered.slice(1, -1)]) {
		const isEnd = index === 0 || index === labels.length - 1;
		const spot = onScreen(label.at);
		if (!isInView(spot, window)) {
			continue;
		}
		const [best] = placesFor(label, spot, rider && onScreen(rider))
			.map((box) => ({ box, cost: costOf(box) }))
			.sort((a, b) => a.cost - b.cost);
		if (isEnd || best.cost < COSTS.off) {
			const { box } = best;
			const furthest = window.width - EDGE - box.width;
			placed.push({
				...label,
				...box,
				key: `${index} ${label.time} ${label.lines.join(" ")}`,
				x: Math.max(EDGE, Math.min(furthest, box.x)),
			});
		}
	}
	return placed;
};
