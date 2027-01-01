/** What's written beside a trip on the map, and where it fits. */

import { clockTime } from "../clock";
import { ridesOf } from "../journey";
import { lastOf } from "../last-of";
import { textWidth } from "../name-size";
import type { Spot } from "../playback/map-space";
import { toSpot } from "../playback/map-space";
import { stationName } from "../playback/stations";
import type { TracedRide } from "../playback/traced";
import type { Option } from "./plan";
import { changeWords, platformName } from "./words";

/** How spots on the flat map land on the screen, in points. */
export interface Projection {
	scale: number;
	x: number;
	y: number;
}

/** The part of the screen that's clear of words and controls. */
export interface Window {
	bottom: number;
	top: number;
	width: number;
}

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
/** Kept between a label and the edge of the screen. */
const EDGE = 12;
/** One point in this many is enough to tell where a line runs. */
const THINNED = 16;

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

/** The corners of a box around a route. */
export const cornersOf = (spots: readonly Spot[]): [Spot, Spot] => {
	const xs = spots.map(([x]) => x);
	const ys = spots.map(([, y]) => y);
	return [
		[Math.min(...xs), Math.min(...ys)],
		[Math.max(...xs), Math.max(...ys)],
	];
};

/** From where the map shows two spots. */
export const projectionOf = (
	[a, b]: readonly [Spot, Spot],
	[onA, onB]: readonly [{ x: number; y: number }, { x: number; y: number }]
): Projection => {
	const scale =
		Math.hypot(onB.x - onA.x, onB.y - onA.y) /
		Math.hypot(b[0] - a[0], b[1] - a[1]);
	return { scale, x: onA.x - a[0] * scale, y: onA.y - a[1] * scale };
};

/**
 * Where the rider gets on, changes and gets off, in that order. `isFull` adds
 * platforms, and what missing a tight change means. `tracks` has the way each
 * ride goes, which may come from another train on the same route.
 */
export const routeLabels = (
	journey: Option,
	tracks: readonly TracedRide[],
	isFull: boolean
): RouteLabel[] => {
	const spotAt = ({ route: { points, spacing } }: TracedRide, at: number) =>
		toSpot(points[Math.round(at / spacing)]);
	const last = lastOf(tracks);
	return [
		...ridesOf(journey.legs).map((ride, index) => {
			const name = stationName(ride.from);
			return {
				at: spotAt(tracks[index], tracks[index].route.stops[0]),
				lines: isFull
					? [
							`${name}, ${platformName(ride)}`,
							...(index > 0 ? changeWords(journey, ride.from) : []),
						]
					: [name],
				time: clockTime(ride.departs),
			};
		}),
		{
			at: spotAt(last, lastOf(last.route.stops)),
			lines: [stationName(lastOf(journey.legs).to)],
			time: clockTime(journey.arrives),
		},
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

/** Every place beside a station that a label could go. */
const placesFor = (
	{ lines, time }: RouteLabel,
	{ x, y }: Box
): (Box & { isBefore: boolean })[] => {
	const height =
		LABEL_SIZES.time.height + lines.length * LABEL_SIZES.line.height;
	const width = Math.max(
		textWidth(time) * LABEL_SIZES.time.font,
		...lines.map((words) => textWidth(words) * LABEL_SIZES.line.font)
	);
	return [false, true].flatMap((isBefore) =>
		SHARES_ABOVE.map((share) => ({
			height,
			isBefore,
			width,
			x: isBefore ? x - BESIDE - width : x + BESIDE,
			y: y - height * share,
		}))
	);
};

/**
 * Puts each label beside its station, where it covers the least of the route and
 * the other labels. Changes come last, and are left out if there's no room.
 */
export const placeLabels = (
	labels: readonly RouteLabel[],
	route: readonly Spot[],
	projection: Projection,
	window: Window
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
		const [best] = placesFor(label, onScreen(label.at))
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
