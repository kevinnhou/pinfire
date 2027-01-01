/** Where everything is on screen at one moment. */
import { lastOf } from "../last-of";
import type { Frame } from "./camera";
import { lookNow } from "./camera";
import type { Spot } from "./map-space";
import { along, METRES_PER_POINT } from "./map-space";
import { platformSide, STATION_ZOOM, spotOn } from "./map-track";
import { clamp, ease, mix } from "./maths";
import type { Playback } from "./playback";
import type { Place, Train } from "./timeline";
import { metresAt, SET_OFF_SECONDS, timeAt, walkShare } from "./timeline";

export interface Car {
	/** In radians. */
	angle: number;
	x: number;
	y: number;
}

export interface TrainScene {
	/** Front to back, in points. Empty while it's out of sight. */
	cars: Car[];
	/** How wide the train is, in points. */
	height: number;
	length: number;
	opacity: number;
	/** The train's time, beside it. */
	tag: { opacity: number; x: number; y: number };
}

export interface RiderScene {
	/** From 0 on foot to 1 on a train. */
	aboard: number;
	opacity: number;
	x: number;
	y: number;
}

export interface Scene {
	/** What a spot is multiplied by, then moved by, to get to the screen. */
	map: { scale: number; x: number; y: number };
	/** The spot in the middle of the frame. */
	middle: Spot;
	/** How far off the rider could still be as they walk in, in points. */
	reach: number;
	rider: RiderScene;
	/** In seconds of playback. */
	seconds: number;
	/** The real time. */
	time: number;
	trains: TrainScene[];
	zoom: number;
}

export const CARS = 8;
/** The size of a train from far out, and close in. */
export const TRAIN_LENGTH = { far: 54, near: 116 };
export const TRAIN_HEIGHT = { far: 11, near: 17 };
const FAR_ZOOM = 13.2;

/** How far off the track a rider stands, and a train's time sits. */
const PLATFORM_POINTS = 25;
const TAG_POINTS = { x: 46, y: 32 };
const TAG_MARGIN = 34;
/** How far below the top of the frame a train's time has faded in by. */
const TAG_CLEAR = { from: 30, to: 60 };

/** How far from halfway a train's time starts to fade. */
const SWAP_METRES = 200;

/** How far away the rider might start from. Their home isn't known. */
const REACH_METRES = 800;

type MapPlace = Scene["map"];

const onScreen = ([x, y]: Spot, map: MapPlace): Spot => {
	"worklet";
	return [x * map.scale + map.x, y * map.scale + map.y];
};

const HIDDEN: TrainScene = {
	cars: [],
	height: 0,
	length: 0,
	opacity: 0,
	tag: { opacity: 0, x: 0, y: 0 },
};

const trainScene = (
	train: Train,
	{
		frame,
		map,
		seconds,
		zoom,
	}: Pick<Scene, "map" | "seconds" | "zoom"> & { frame: Frame }
): TrainScene => {
	"worklet";
	const metres = metresAt(train, seconds);
	if (metres === undefined) {
		return HIDDEN;
	}
	const { track } = train;
	const close = clamp((zoom - FAR_ZOOM) / (STATION_ZOOM - FAR_ZOOM), 0, 1);
	// From very far out, even the small size would cover several stations.
	const shrink = clamp((zoom - 9.5) / 3, 0.5, 1);
	const length = mix(TRAIN_LENGTH.far, TRAIN_LENGTH.near, close) * shrink;
	const carMetres = (length / CARS) * (METRES_PER_POINT / map.scale);

	const jointAt = (joint: number) =>
		onScreen(spotOn(track, metres + (joint - CARS / 2) * carMetres, zoom), map);
	const cars: Car[] = [];
	let back = jointAt(0);
	for (let car = 1; car <= CARS; car += 1) {
		const front = jointAt(car);
		cars.push({
			angle: Math.atan2(front[1] - back[1], front[0] - back[0]),
			x: (back[0] + front[0]) / 2,
			y: (back[1] + front[1]) / 2,
		});
		back = front;
	}

	const opacity =
		clamp((seconds - train.appears) / 0.3, 0, 1) *
		clamp((train.gone - seconds) / 0.7, 0, 1);
	const isClose = clamp((zoom - 14.3) / 0.5, 0, 1);
	const isHere = clamp((train.leaves + 1.2 - seconds) / 0.4, 0, 1);
	const [x, y] = onScreen(spotOn(track, metres, zoom), map);
	const [start, end] = [train.halts[0].at, lastOf(train.halts).at];
	const pastMiddle = metres - (start + end) / 2;
	const station = pastMiddle < 0 ? start : end;
	const side = platformSide(track, station, zoom, metres);
	const tagY = y - side[1] * TAG_POINTS.y;
	// The words above can take up an extra line.
	const isClear = clamp(
		(tagY - frame.top - TAG_CLEAR.from) / (TAG_CLEAR.to - TAG_CLEAR.from),
		0,
		1
	);
	// Its time can change sides halfway, so it's gone for a moment there.
	const hasSide =
		start === end ? 1 : clamp(Math.abs(pastMiddle) / SWAP_METRES, 0, 1);
	return {
		cars,
		height: mix(TRAIN_HEIGHT.far, TRAIN_HEIGHT.near, close),
		length,
		opacity,
		tag: {
			opacity: opacity * isClose * isHere * isClear * hasSide,
			x: clamp(
				x - side[0] * TAG_POINTS.x,
				TAG_MARGIN,
				frame.width - TAG_MARGIN
			),
			y: tagY,
		},
	};
};

const placeOnScreen = (
	place: Place,
	{ timeline: { trains } }: Playback,
	{ map, seconds, zoom }: Pick<Scene, "map" | "seconds" | "zoom">
): Spot => {
	"worklet";
	if (place.kind === "path") {
		const { phase } = place;
		return onScreen(along(phase.path, walkShare(phase, seconds)), map);
	}
	const train = trains[place.train];
	if (place.kind === "aboard") {
		const last = lastOf(train.halts);
		const metres = seconds > last.from ? last.at : metresAt(train, seconds);
		return onScreen(
			spotOn(train.track, metres ?? train.halts[0].at, zoom),
			map
		);
	}
	const side = platformSide(train.track, place.at, zoom);
	const off = PLATFORM_POINTS * clamp((zoom - 12.4) / 2, 0, 1);
	const [x, y] = onScreen(spotOn(train.track, place.at, zoom), map);
	return [x + side[0] * off, y + side[1] * off];
};

const riderScene = (
	playback: Playback,
	view: Pick<Scene, "map" | "seconds" | "zoom">
): RiderScene => {
	"worklet";
	const { moves, reaches } = playback.timeline;
	const { seconds } = view;
	let i = moves.length - 1;
	while (i > 0 && moves[i].from > seconds) {
		i -= 1;
	}
	const { from, seconds: takes, to } = moves[i];
	const before = moves[Math.max(0, i - 1)].to;
	const share = i === 0 ? 1 : ease((seconds - from) / takes);
	const start = placeOnScreen(before, playback, view);
	const end = placeOnScreen(to, playback, view);
	return {
		aboard: mix(
			before.kind === "aboard" ? 1 : 0,
			to.kind === "aboard" ? 1 : 0,
			share
		),
		opacity: clamp((seconds - reaches + 0.35) / 0.35, 0, 1),
		x: mix(start[0], end[0], share),
		y: mix(start[1], end[1], share),
	};
};

export const sceneAt = (
	playback: Playback,
	frame: Frame,
	seconds: number
): Scene => {
	"worklet";
	const { camera, timeline } = playback;
	const { x, y, zoom } = lookNow(camera, seconds);
	const scale = 2 ** zoom;
	const map = {
		scale,
		x: frame.width / 2 - x * scale,
		y: (frame.top + frame.bottom) / 2 - y * scale,
	};
	const view = { map, seconds, zoom };
	const walkedIn = ease(
		(seconds - SET_OFF_SECONDS) / (timeline.reaches - SET_OFF_SECONDS)
	);
	return {
		...view,
		middle: [x, y],
		reach: ((REACH_METRES * scale) / METRES_PER_POINT) * (1 - walkedIn),
		rider: riderScene(playback, view),
		time: timeAt(timeline.clock, seconds),
		trains: timeline.trains.map((train) =>
			trainScene(train, { ...view, frame })
		),
	};
};
