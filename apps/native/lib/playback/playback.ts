/** Everything a playback needs, worked out once before it starts. */
import type { Camera, Frame } from "./camera";
import { cameraFor } from "./camera";
import type { Headline } from "./headlines";
import { headlinesOf } from "./headlines";
import type { StationLabel } from "./labels";
import { labelsOf } from "./labels";
import type { Spot } from "./map-space";
import { STATION_ZOOM, spotOn } from "./map-track";
import type { Timeline } from "./timeline";
import { timelineOf } from "./timeline";
import type { TracedMorning } from "./traced";

/** How fast it can play, next to the usual. */
export const SPEEDS = { faster: 1.5, normal: 1, slower: 0.7 } as const;

export type Speed = keyof typeof SPEEDS;

export interface Playback {
	camera: Camera;
	headlines: Headline[];
	/** The first station. */
	home: Spot;
	labels: StationLabel[];
	timeline: Timeline;
}

const homeOf = ({ phases, trains }: Timeline): Spot => {
	const [, first] = phases;
	if (first.kind === "walk") {
		return first.path[0];
	}
	const [{ halts, track }] = trains;
	return spotOn(track, halts[0].at, STATION_ZOOM);
};

/** With `isStill`, for Reduce Motion, the map shows the whole trip throughout. */
export const playbackOf = (
	morning: TracedMorning,
	frame: Frame,
	isStill: boolean
): Playback => {
	const timeline = timelineOf(morning);
	const home = homeOf(timeline);
	return {
		camera: cameraFor(timeline, home, frame, isStill),
		headlines: headlinesOf(morning, timeline),
		home,
		labels: labelsOf(morning, timeline),
		timeline,
	};
};
