/** Where the map looks, worked out ahead of time so it can glide. */
import { lastOf } from "../last-of";
import { SAMPLE_METRES } from "../track";
import type { Spot } from "./map-space";
import { along, METRES_PER_POINT } from "./map-space";
import { NAMES_ZOOM, STATION_ZOOM, spotOn } from "./map-track";
import { blurred, clamp, ease, mix } from "./maths";
import type { Phase, Timeline, Train } from "./timeline";
import { metresAt, SET_OFF_SECONDS, walkShare } from "./timeline";

/** The part of the screen that's clear of words and controls. */
export interface Frame {
	bottom: number;
	height: number;
	/** How much more is covered at the bottom once it's over. */
	panel: number;
	top: number;
	width: number;
}

export interface Look {
	x: number;
	y: number;
	zoom: number;
}

/** For each frame, one after another. */
export interface Camera {
	x: number[];
	y: number[];
	zoom: number[];
}

const FRAMES_PER_SECOND = 60;
const SET_OFF_ZOOM = 14.15;
const WALK_ZOOM = 16.2;
/** The closest it shows a whole trip, where the overlay still has its names. */
const OVERVIEW_ZOOM = NAMES_ZOOM - 0.2;
/** How close to ride along, however slow or fast the trip. */
const RIDE_ZOOMS = { closest: 13.6, furthest: 12.2 };
/** How fast the map may go by on a ride, in points a second. */
const MAP_SPEED = 105;

/** It moves in on a station this long before the train gets there. */
const CLOSE_IN_SECONDS = 0.9;
/** It stays where they got off this long before looking for the next train. */
const LINGER_SECONDS = 1.2;
const MOVE_BLUR_SECONDS = 0.34;
const ZOOM_BLUR_SECONDS = 0.62;
/** When it pulls back to the whole trip, after arriving, and for how long. */
const PULL_BACK_AFTER = 0.9;
const PULL_BACK_SECONDS = 2.3;
/** Room around the whole trip, in points. */
const MARGIN = { x: 110, y: 60 };

const lookAt = ([x, y]: Spot, zoom: number): Look => ({ x, y, zoom });

const atHalt = ({ halts, track }: Train, index: number) =>
	lookAt(spotOn(track, halts[index].at, STATION_ZOOM), STATION_ZOOM);

/** Where a phase leaves off. */
const restOf = (phase: Phase, { trains }: Timeline, home: Spot): Look => {
	if (phase.kind === "walk") {
		return lookAt(lastOf(phase.path), WALK_ZOOM);
	}
	if (phase.kind === "ride") {
		const train = trains[phase.train];
		return atHalt(train, train.halts.length - 1);
	}
	return lookAt(home, STATION_ZOOM);
};

const followRide = (train: Train, to: number, zoom: number, t: number) => {
	const closer = t > to - CLOSE_IN_SECONDS ? STATION_ZOOM : zoom;
	return lookAt(spotOn(train.track, metresAt(train, t) ?? 0, closer), closer);
};

/** Before any gliding. */
const focusAt = (
	timeline: Timeline,
	home: Spot,
	rideZoom: number,
	t: number
): Look => {
	const index = timeline.phases.findLastIndex(({ from }) => from <= t);
	const phase = timeline.phases[index];
	if (phase.kind === "to-station") {
		const share = (t - SET_OFF_SECONDS) / (phase.to - SET_OFF_SECONDS);
		return lookAt(home, mix(SET_OFF_ZOOM, STATION_ZOOM, ease(share)));
	}
	if (phase.kind === "walk") {
		return lookAt(along(phase.path, walkShare(phase, t)), WALK_ZOOM);
	}
	if (phase.kind === "ride") {
		return followRide(timeline.trains[phase.train], phase.to, rideZoom, t);
	}
	if (phase.kind === "wait" && t > phase.from + LINGER_SECONDS) {
		return atHalt(timeline.trains[phase.train], 0);
	}
	return restOf(timeline.phases[index - 1], timeline, home);
};

/** Far enough out that long trips don't race by. */
const rideZoomFor = (trains: readonly Train[]): number => {
	let [metres, seconds] = [0, 0];
	for (const { halts } of trains) {
		for (const [i, { at, from }] of halts.slice(1).entries()) {
			metres += at - halts[i].at;
			seconds += from - halts[i].to;
		}
	}
	return clamp(
		Math.log2((METRES_PER_POINT * MAP_SPEED * seconds) / metres),
		RIDE_ZOOMS.furthest,
		RIDE_ZOOMS.closest
	);
};

/** The whole trip, above whatever covers the bottom at the end. */
const overviewOf = ({ phases, trains }: Timeline, frame: Frame): Look => {
	const spots = [
		...phases.flatMap((phase) => (phase.kind === "walk" ? phase.path : [])),
		...trains
			.filter(({ isMissed }) => !isMissed)
			.flatMap(({ halts, track }) => {
				const [from, to] = [halts[0].at, lastOf(halts).at];
				const steps = Math.ceil((to - from) / (8 * SAMPLE_METRES));
				return Array.from({ length: steps + 1 }, (_, i) =>
					spotOn(track, mix(from, to, i / steps), OVERVIEW_ZOOM - 2)
				);
			}),
	];
	const xs = spots.map(([x]) => x);
	const ys = spots.map(([, y]) => y);
	const [left, right] = [Math.min(...xs), Math.max(...xs)];
	const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
	const zoom = Math.min(
		Math.log2((frame.width - MARGIN.x) / (right - left)),
		Math.log2(
			(frame.bottom - frame.panel - frame.top - MARGIN.y) / (bottom - top)
		),
		OVERVIEW_ZOOM
	);
	return {
		x: (left + right) / 2,
		y: (top + bottom) / 2 + frame.panel / 2 / 2 ** zoom,
		zoom,
	};
};

/** Turns every change of direction into a glide. */
const glide = (values: readonly number[], seconds: number): number[] =>
	blurred(
		values,
		Math.round((seconds * FRAMES_PER_SECOND) / 1.6),
		(end) => end
	);

/**
 * Zooms from one look to another. Its place follows the zoom, so what it's
 * leaving stays in view until the rest has come in.
 */
const between = (from: Look, to: Look, share: number): Look => {
	const zoom = mix(from.zoom, to.zoom, share);
	const moved =
		Math.abs(from.zoom - to.zoom) > 0.05
			? (2 ** -zoom - 2 ** -from.zoom) / (2 ** -to.zoom - 2 ** -from.zoom)
			: share;
	return { x: mix(from.x, to.x, moved), y: mix(from.y, to.y, moved), zoom };
};

const toCamera = (looks: readonly Look[]): Camera => ({
	x: looks.map(({ x }) => x),
	y: looks.map(({ y }) => y),
	zoom: looks.map(({ zoom }) => zoom),
});

/** With `isStill`, for Reduce Motion, it shows the whole trip throughout. */
export const cameraFor = (
	timeline: Timeline,
	home: Spot,
	frame: Frame,
	isStill: boolean
): Camera => {
	const overview = overviewOf(timeline, frame);
	if (isStill) {
		return toCamera([overview, overview]);
	}
	const rideZoom = rideZoomFor(timeline.trains);
	const arrived = lastOf(timeline.phases).from;
	const frames = Math.ceil(timeline.end * FRAMES_PER_SECOND) + 1;
	const times = Array.from({ length: frames }, (_, i) => i / FRAMES_PER_SECOND);
	const { x, y, zoom } = toCamera(
		times.map((t) => focusAt(timeline, home, rideZoom, t))
	);
	const [smoothX, smoothY] = [x, y].map((v) => glide(v, MOVE_BLUR_SECONDS));
	const smoothZoom = glide(zoom, ZOOM_BLUR_SECONDS);
	return toCamera(
		times.map((t, i) => {
			const share = (t - arrived - PULL_BACK_AFTER) / PULL_BACK_SECONDS;
			const look = { x: smoothX[i], y: smoothY[i], zoom: smoothZoom[i] };
			return between(look, overview, ease(ease(share)));
		})
	);
};

export const lookNow = ({ x, y, zoom }: Camera, seconds: number): Look => {
	"worklet";
	const last = x.length - 1;
	const at = clamp(seconds * FRAMES_PER_SECOND, 0, last);
	const i = Math.min(Math.floor(at), last - 1);
	return {
		x: mix(x[i], x[i + 1], at - i),
		y: mix(y[i], y[i + 1], at - i),
		zoom: mix(zoom[i], zoom[i + 1], at - i),
	};
};
