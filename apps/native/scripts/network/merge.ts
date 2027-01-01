/** Brings lines that share track onto one path down the middle. */

import type { Vec } from "../../lib/track";
import { between, resample } from "../../lib/track";
import { dot, headingAt, minus, soften, thin, unfold } from "./geometry";
import { Neighbours } from "./neighbours";

export interface Track {
	line: string;
	points: Vec[];
}

/** Closer points than this only add noise to the direction. */
const NOISE_METRES = 10;
/** Wide enough for the platforms at Central. */
const SHARED_METRES = 200;
/** Metro has its own tunnels, so it joins only where it's right alongside. */
const METRO_SHARED_METRES = 70;
const ROUNDS = 14;
/** Rounds off the kink left where a line joins or leaves the others. */
const FINISH_REACH = 4;

const JOIN_METRES = 400;
const JOIN_STRAIGHTNESS = 0.6;
/** Samples dropped each side of a join, which then curves across the gap. */
const JOIN_TRIM = 8;

export const cleanTrack = (points: readonly Vec[]): Vec[] =>
	resample(unfold(thin(points, NOISE_METRES)));

const joined = (a: readonly Vec[], b: readonly Vec[]): Vec[] | undefined => {
	const last = a.length - 1;
	const [end, start] = [a[last], b[0]];
	const straightness = dot(
		headingAt(a, last, JOIN_TRIM),
		headingAt(b, 0, JOIN_TRIM)
	);
	if (between(end, start) > JOIN_METRES || straightness < JOIN_STRAIGHTNESS) {
		return;
	}
	return resample([...a.slice(0, -JOIN_TRIM), ...b.slice(JOIN_TRIM)]);
};

const joinEitherWay = (a: readonly Vec[], b: readonly Vec[]) =>
	joined(a, b) ??
	joined(a, b.toReversed()) ??
	joined(a.toReversed(), b) ??
	joined(a.toReversed(), b.toReversed());

/**
 * Some lines come as halves that end where they meet, like T1 at Central. Left
 * apart, each would be drawn with its own end there.
 */
export const joinHalves = (tracks: readonly Track[]): Track[] => {
	const whole: Track[] = [];
	for (const track of tracks) {
		let isJoined = false;
		for (const earlier of whole) {
			const points =
				earlier.line === track.line &&
				joinEitherWay(earlier.points, track.points);
			if (points) {
				earlier.points = points;
				isJoined = true;
				break;
			}
		}
		if (!isJoined) {
			whole.push({ ...track });
		}
	}
	return whole;
};

/**
 * Pulls each path towards the parallel ones around it, closest strongest, until
 * those sharing track lie on top of each other.
 */
export const mergeTracks = (
	tracks: readonly Track[],
	isMetro: (line: string) => boolean
): Track[] => {
	const metro = tracks.map(({ line }) => isMetro(line));
	let paths = tracks.map(({ points }) => points);

	for (let round = 0; round < ROUNDS; round += 1) {
		const current = paths;
		const neighbours = new Neighbours(current);
		paths = current.map((path, p) => {
			const pulled = path.map((point, i): Vec => {
				let [east, north] = point;
				let total = 1;
				for (const near of neighbours.of(p, i, SHARED_METRES)) {
					const reach =
						metro[near.path] === metro[p] ? SHARED_METRES : METRO_SHARED_METRES;
					if (near.metres >= reach) {
						continue;
					}
					const weight = (1 - (near.metres / reach) ** 2) ** 2;
					// Aim square across, so samples don't bunch up along the track.
					const other = current[near.path];
					const heading = headingAt(other, near.index, 2);
					const along = dot(minus(point, other[near.index]), heading);
					east += weight * (other[near.index][0] + along * heading[0]);
					north += weight * (other[near.index][1] + along * heading[1]);
					total += weight;
				}
				return [east / total, north / total];
			});
			return resample(soften(pulled, 1));
		});
	}

	return tracks.map(({ line }, i) => ({
		line,
		points: soften(paths[i], FINISH_REACH),
	}));
};
