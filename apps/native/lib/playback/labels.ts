/** The names of the stations the rider uses, for when the map is close in. */

import { lastOf } from "../last-of";
import { stationName } from "../station-index";
import type { Spot } from "./map-space";
import { platformSide, STATION_ZOOM, spotOn } from "./map-track";
import type { Morning } from "./morning";
import type { Timeline } from "./timeline";

export interface StationLabel {
	at: Spot;
	name: string;
	/** From its spot to the middle of its name, in points. */
	offset: Spot;
	/**
	 * When it stays on however far out the map is, in seconds of playback. Only
	 * for stations reached on foot, which the rail overlay doesn't mark.
	 */
	staysFrom?: number;
}

/** About half the width of each letter. */
const HALF_LETTER = 4.4;
const BESIDE_TRAIN = 44;
const BELOW_TRAIN = 52;
const BESIDE_DOT = 22;
/** Keeps a name off the path that starts or ends there. */
const CLEAR_OF_PATH = 36;

export const labelsOf = (
	{ legs }: Morning,
	{ phases, trains }: Timeline
): StationLabel[] => {
	const labels = new Map<string, StationLabel>();
	for (const { halts, isMissed, ride, track } of trains) {
		const ends = [
			[ride.from, halts[0]],
			[ride.to, lastOf(halts)],
		] as const;
		for (const [station, { at }] of isMissed ? [] : ends) {
			const name = stationName(station);
			const side = platformSide(track, at, STATION_ZOOM);
			labels.set(station, {
				at: spotOn(track, at, STATION_ZOOM),
				name,
				offset: [
					side[0] * (BESIDE_TRAIN + name.length * HALF_LETTER),
					side[1] * BELOW_TRAIN,
				],
			});
		}
	}

	const arrives = lastOf(phases).from;
	for (const phase of phases) {
		if (phase.kind !== "walk") {
			continue;
		}
		const { from, to } = legs[phase.leg];
		const [start] = phase.path;
		const end = lastOf(phase.path);
		for (const [station, at, other] of [
			[from, start, end],
			[to, end, start],
		] as const) {
			const label = labels.get(station);
			const name = stationName(station);
			labels.set(
				station,
				label
					? {
							...label,
							offset: [
								label.offset[0],
								label.offset[1] +
									(other[1] < at[1] ? CLEAR_OF_PATH : -CLEAR_OF_PATH),
							],
						}
					: {
							at,
							name,
							offset: [-BESIDE_DOT - name.length * HALF_LETTER, 0],
							staysFrom: arrives,
						}
			);
		}
	}
	return [...labels.values()];
};
