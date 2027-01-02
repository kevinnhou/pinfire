/** Where the map looks to show a trip, and where that puts things on screen. */
import type { Spot } from "../playback/map-space";
import { toCoordinate } from "../playback/map-space";
import type { Subject } from "./camera-owner";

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

/** The top left of a box, then its bottom right. */
export type Corners = readonly [Spot, Spot];

/** What to show in the part of the screen that's clear. */
export interface Focus {
	corners: Corners;
	/** What it's about. The same one can change shape as more is known. */
	subject: Subject;
	window: Window;
}

interface Point {
	x: number;
	y: number;
}

/** Where the map's camera is, and where that has put everything. */
export interface View {
	/** In metres above the ground. */
	altitude: number;
	/** Where the camera's middle shows, which isn't the middle of the screen. */
	middle: Point;
	projection: Projection;
}

/**
 * iOS blurs the top of every map, behind the clock. That part is kept above the
 * screen, so what shows is clear right to the edge.
 */
export const ABOVE_SCREEN = 128;
/** Room for the words beside a trip, and above and below it. */
const ROOM = { x: 96, y: 40 };
/** A short trip still shows the streets around it. */
const CLOSEST_ZOOM = 13;
/** Near enough that moving again would only look like a twitch. */
const CLOSE_ENOUGH = 6;

/** The corners of a box around some spots. */
export const cornersOf = (spots: readonly Spot[]): Corners => {
	const xs = spots.map(([x]) => x);
	const ys = spots.map(([, y]) => y);
	return [
		[Math.min(...xs), Math.min(...ys)],
		[Math.max(...xs), Math.max(...ys)],
	];
};

/** From where the map shows the corners of a box. */
export const projectionOf = (
	[a, b]: Corners,
	[onA, onB]: readonly [Point, Point]
): Projection => {
	const scale =
		Math.hypot(onB.x - onA.x, onB.y - onA.y) /
		Math.hypot(b[0] - a[0], b[1] - a[1]);
	return { scale, x: onA.x - a[0] * scale, y: onA.y - a[1] * scale };
};

/** How a box fits in the clear part of the screen. */
export const fitted = (
	[a, b]: Corners,
	{ bottom, top, width }: Window
): Projection => {
	const scale = Math.min(
		(width - 2 * ROOM.x) / (b[0] - a[0]),
		(bottom - top - 2 * ROOM.y) / (b[1] - a[1]),
		2 ** CLOSEST_ZOOM
	);
	return {
		scale,
		x: width / 2 - ((a[0] + b[0]) / 2) * scale,
		y: (top + bottom) / 2 - ((a[1] + b[1]) / 2) * scale,
	};
};

/** Whether a box already sits about where it would be moved to. */
export const isCloseTo = (
	corners: Corners,
	now: Projection,
	next: Projection
): boolean =>
	corners.every(
		([x, y]) =>
			Math.abs(x * (now.scale - next.scale) + now.x - next.x) < CLOSE_ENOUGH &&
			Math.abs(y * (now.scale - next.scale) + now.y - next.y) < CLOSE_ENOUGH
	);

/** The camera that shows the next view, worked out from what this one shows. */
export const cameraFor = (
	{ altitude, middle, projection }: View,
	next: Projection
) => ({
	altitude: (altitude * projection.scale) / next.scale,
	center: toCoordinate([
		(middle.x - next.x) / next.scale,
		(middle.y - next.y) / next.scale,
	]),
	heading: 0,
	pitch: 0,
});
