/**
 * Track as the map draws it. The rail overlay rounds lines off by a set amount
 * on screen, so they curve more the further out the map is. Trains need the same
 * rounding to sit on the line. See `NetworkGeometry.swift`.
 */
import type { Spot } from "./map-space";
import { METRES_PER_POINT, toSpot } from "./map-space";
import { blurred, clamp, mix } from "./maths";
import type { Route } from "./route";

const LOWEST_ZOOM = 11;
const ZOOM_STEP = 1.5;
const LEVELS = 4;

export interface MapTrack {
	/** For each zoom from the lowest up: x and y, over and over. */
	levels: number[][];
	/** Metres between points. */
	spacing: number;
}

/** What `smoothed` in `NetworkGeometry.swift` does. */
const smoothed = (values: readonly number[], sigma: number) =>
	blurred(
		values,
		Math.floor(Math.floor(2 * sigma) / 2),
		(end, mirrored) => 2 * end - mirrored
	);

export const mapTrackOf = ({ points, spacing }: Route): MapTrack => {
	const levels = Array.from({ length: LEVELS }, (_, level) => {
		const zoom = LOWEST_ZOOM + level * ZOOM_STEP;
		const samplesPerPoint = METRES_PER_POINT / 2 ** zoom / spacing;
		const round = (values: number[]) =>
			smoothed(
				smoothed(values, clamp(5 * samplesPerPoint, 1.6, 40)),
				Math.max(2.2 * samplesPerPoint, 1)
			);
		const east = round(points.map((point) => point[0]));
		const north = round(points.map((point) => point[1]));
		return east.flatMap((value, i) => toSpot([value, north[i]]));
	});
	return { levels, spacing };
};

export const spotOn = (
	{ levels, spacing }: MapTrack,
	metres: number,
	zoom: number
): Spot => {
	"worklet";
	const level = clamp((zoom - LOWEST_ZOOM) / ZOOM_STEP, 0, LEVELS - 1);
	const lower = Math.min(LEVELS - 2, Math.floor(level));
	const [low, high] = [levels[lower], levels[lower + 1]];
	const last = low.length / 2 - 1;
	const at = clamp(metres / spacing, 0, last);
	const i = Math.min(Math.floor(at), last - 1);
	const read = (values: number[], axis: number) =>
		mix(values[i * 2 + axis], values[i * 2 + 2 + axis], at - i);
	return [
		mix(read(low, 0), read(high, 0), level - lower),
		mix(read(low, 1), read(high, 1), level - lower),
	];
};

/** How far either side to look, in points, to tell which way track points. */
const HEADING_POINTS = 60;
/** Less lean than this counts as straight up and down. */
const LEVEL = 0.2;

/** From here in, the playback names stations itself instead of the overlay. */
export const NAMES_ZOOM = 14;
/** How far in the map is at a station. */
export const STATION_ZOOM = 15.3;

/** A direction on screen, a quarter turn from the way the track goes. */
const acrossTrack = (track: MapTrack, metres: number, zoom: number): Spot => {
	"worklet";
	const reach = (HEADING_POINTS * METRES_PER_POINT) / 2 ** zoom;
	const back = spotOn(track, metres - reach, zoom);
	const front = spotOn(track, metres + reach, zoom);
	const length = Math.hypot(front[0] - back[0], front[1] - back[1]) || 1;
	return [(back[1] - front[1]) / length, (front[0] - back[0]) / length];
};

/**
 * Which side of the track a station's platform goes, as a direction on screen.
 * It's the lower side, or the left of upright track.
 *
 * With `metres`, it's the same side further along. Deciding again there could
 * swap sides where the track curves.
 */
export const platformSide = (
	track: MapTrack,
	station: number,
	zoom: number,
	metres = station
): Spot => {
	"worklet";
	const [right, down] = acrossTrack(track, station, STATION_ZOOM);
	const isOtherSide = Math.abs(down) > LEVEL ? down < 0 : right > 0;
	const [x, y] = acrossTrack(track, metres, zoom);
	return isOtherSide ? [-x, -y] : [x, y];
};
