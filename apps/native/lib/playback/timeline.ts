/**
 * When everything happens in a playback. Real minutes are squeezed into a few
 * seconds, with longer for the moments that matter.
 *
 * Everything else is worked out from a time in seconds since the start, so
 * pausing and sliding back and forth are exact.
 */

import type { Ride, Walk } from "@pinfire/trips/journey";
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { lastOf } from "../last-of";
import { toVec } from "../track";
import type { Spot } from "./map-space";
import { toSpot } from "./map-space";
import type { MapTrack } from "./map-track";
import { mapTrackOf } from "./map-track";
import { clamp, mix } from "./maths";
import { RUN_ON_METRES } from "./route";
import type { TracedMorning, TracedRide } from "./traced";

/** What the rider is doing. Times are in seconds of playback. */
interface Span {
	from: number;
	to: number;
}
interface RidePhase extends Span {
	/** Which of the morning's legs. */
	leg: number;
	/** Which of the trains. */
	train: number;
}
export type Phase =
	| (Span & { kind: "arrived" })
	| (Span & { kind: "to-station" })
	| (RidePhase & { kind: "ride" })
	| (RidePhase & { kind: "wait" })
	| WalkPhase;
export interface WalkPhase extends Span {
	kind: "walk";
	leg: number;
	path: Spot[];
}

/** A train stopped at a station. */
interface Halt extends Span {
	/** Metres along its track. */
	at: number;
}

export interface Train {
	/** When it comes into sight. */
	appears: number;
	/** When it's out of sight again. */
	gone: number;
	halts: Halt[];
	isMissed: boolean;
	/** When it pulls out of its last halt. */
	leaves: number;
	ride: Ride;
	track: MapTrack;
}

/** Somewhere the rider can be. They go from each to the next. */
export type Place =
	| { kind: "aboard"; train: number }
	| { kind: "path"; phase: WalkPhase }
	| { at: number; kind: "platform"; train: number };

export interface Move {
	/** When they start going there. */
	from: number;
	/** How long it takes them. */
	seconds: number;
	to: Place;
}

/** Real times against seconds of playback, in order. */
type Clock = [seconds: number, at: number][];

export interface Timeline {
	clock: Clock;
	end: number;
	moves: Move[];
	phases: Phase[];
	/** When the rider gets to the first station. */
	reaches: number;
	trains: Train[];
}

/** Before they set off. */
export const SET_OFF_SECONDS = 0.9;
const TO_STATION_SECONDS = 3.4;
const WALK_SECONDS = 3;
/** The end, once they've arrived. */
const ARRIVED_SECONDS = 3.9;

const APPROACH_SECONDS = 2.6;
const DEPART_SECONDS = 2.6;
/** How long a train stands before the rider's stop is over. */
const BOARD_SECONDS = 1.15;
/** How long a train stands after they get off. */
const EMPTY_SECONDS = 0.95;
/** Getting on and off, and crossing to another platform. */
const STEP_SECONDS = 0.5;
const STEP_ON_BEFORE = 0.7;
const STEP_OFF_AFTER = 0.25;
const CROSS_AFTER = 0.9;
const CROSS_SECONDS = 0.8;
/** When a walk starts, after getting off. */
export const WALK_AFTER = 0.8;

/** The most time all rides can take. Longer ones are all sped up evenly. */
const LONGEST_RIDING_SECONDS = 42;

/** Longer runs take longer, as they do for real. */
const runSeconds = (ms: number) =>
	clamp(0.75 + (ms / MINUTE_MS) * 0.5, 1.3, 4.6);
const haltSeconds = (ms: number) =>
	clamp(0.62 + (ms / MINUTE_MS) * 0.18, 0.62, 1);
/** When another train has just been in, it needs time to clear the station. */
const waitSeconds = (ms: number, isBusy: boolean) =>
	isBusy
		? clamp(4 + (ms / MINUTE_MS) * 0.06, 4.2, 5)
		: clamp(2 + (ms / MINUTE_MS) * 0.09, 2.2, 3.4);

const ridingSeconds = ({ stops }: Ride) =>
	stops
		.slice(1)
		.reduce(
			(sum, { arrives, departs }, i) =>
				sum +
				runSeconds(arrives - stops[i].departs) +
				haltSeconds(departs - arrives),
			0
		);

/** Reads the clock from one of its columns to the other. */
const read = (clock: Clock, value: number, from: 0 | 1, to: 0 | 1): number => {
	"worklet";
	let i = 1;
	while (i < clock.length - 1 && clock[i][from] < value) {
		i += 1;
	}
	const [before, after] = [clock[i - 1], clock[i]];
	const length = after[from] - before[from] || 1;
	const share = clamp((value - before[from]) / length, 0, 1);
	return mix(before[to], after[to], share);
};

/** The real time at a moment of playback. */
export const timeAt = (clock: Clock, seconds: number): number => {
	"worklet";
	return read(clock, seconds, 0, 1);
};

/** Adds to a timeline one leg at a time. */
class Builder {
	readonly clock: Clock;
	readonly moves: Move[] = [];
	readonly phases: Phase[];
	readonly trains: Train[] = [];
	readonly #morning: TracedMorning;
	readonly #pace: number;
	#now = SET_OFF_SECONDS + TO_STATION_SECONDS;

	constructor(morning: TracedMorning) {
		this.#morning = morning;
		this.clock = [
			[0, morning.leaves],
			[SET_OFF_SECONDS, morning.leaves],
			[this.#now, morning.reaches],
		];
		this.phases = [{ from: 0, kind: "to-station", to: this.#now }];
		const riding = morning.legs.reduce(
			(sum, leg) => sum + (leg.mode === "walk" ? 0 : ridingSeconds(leg)),
			0
		);
		this.#pace = Math.min(1, LONGEST_RIDING_SECONDS / riding);
	}

	/** Lets some playback go by, until a real time. */
	#pass(seconds: number, until: number) {
		this.#now += seconds;
		this.clock.push([this.#now, until]);
	}

	walk({ arrives, departs, path }: Walk, leg: number) {
		const from = this.#now;
		const isFirst = this.moves.length === 0;
		this.#pass(WALK_AFTER, departs);
		this.#pass(WALK_SECONDS, arrives);
		const phase: WalkPhase = {
			from,
			kind: "walk",
			leg,
			path: path.map((position) => toSpot(toVec(position))),
			to: this.#now,
		};
		this.phases.push(phase);
		this.moves.push({
			from: isFirst ? from : from + WALK_AFTER,
			seconds: isFirst ? 0 : STEP_SECONDS,
			to: { kind: "path", phase },
		});
	}

	ride(ride: TracedRide, leg: number) {
		const train = this.trains.length;
		const { departs, route, stops } = ride;
		const before = this.#morning.legs[leg - 1];
		const isChange = before !== undefined && before.mode !== "walk";

		const from = this.#now;
		const since = before?.arrives ?? this.#morning.reaches;
		const isBusy =
			isChange || (leg === 0 && Boolean(this.#morning.missedInView));
		this.#pass(waitSeconds(Math.max(0, departs - since), isBusy), departs);
		const boarded = this.#now;
		this.phases.push({ from, kind: "wait", leg, to: boarded, train });

		const halts = [
			{ at: route.stops[0], from: boarded - BOARD_SECONDS, to: boarded },
		];
		for (const [i, stop] of stops.slice(1).entries()) {
			this.#pass(
				runSeconds(stop.arrives - stops[i].departs) * this.#pace,
				stop.arrives
			);
			const arrived = this.#now;
			if (i < stops.length - 2) {
				this.#pass(
					haltSeconds(stop.departs - stop.arrives) * this.#pace,
					stop.departs
				);
			}
			halts.push({ at: route.stops[i + 1], from: arrived, to: this.#now });
		}
		this.phases.push({
			from: boarded,
			kind: "ride",
			leg,
			to: this.#now,
			train,
		});

		const leaves = this.#now + EMPTY_SECONDS;
		this.trains.push({
			appears: halts[0].from - APPROACH_SECONDS,
			gone: leaves + DEPART_SECONDS,
			halts,
			isMissed: false,
			leaves,
			ride,
			track: mapTrackOf(route),
		});
		this.moves.push(
			{
				from: isChange ? from + CROSS_AFTER : from,
				seconds: isChange ? CROSS_SECONDS : STEP_SECONDS,
				to: { at: route.stops[0], kind: "platform", train },
			},
			{
				from: boarded - STEP_ON_BEFORE,
				seconds: STEP_SECONDS,
				to: { kind: "aboard", train },
			},
			{
				from: this.#now + STEP_OFF_AFTER,
				seconds: STEP_SECONDS,
				to: {
					at: lastOf(route.stops),
					kind: "platform",
					train,
				},
			}
		);
	}

	/** Once every leg is in, as it runs on the same clock. */
	miss(ride: TracedRide) {
		const { route } = ride;
		const leaves = read(this.clock, ride.departs, 1, 0);
		this.trains.push({
			appears: leaves - BOARD_SECONDS - APPROACH_SECONDS,
			gone: leaves + DEPART_SECONDS,
			halts: [{ at: route.stops[0], from: leaves - BOARD_SECONDS, to: leaves }],
			isMissed: true,
			leaves,
			ride,
			track: mapTrackOf(route),
		});
	}

	finish(): Timeline {
		const from = this.#now;
		const end = from + ARRIVED_SECONDS;
		this.phases.push({ from, kind: "arrived", to: end });
		const { clock, moves, phases, trains } = this;
		return { clock, end, moves, phases, reaches: phases[0].to, trains };
	}
}

export const timelineOf = (morning: TracedMorning): Timeline => {
	const builder = new Builder(morning);
	for (const [i, leg] of morning.legs.entries()) {
		if (leg.mode === "walk") {
			builder.walk(leg, i);
		} else {
			builder.ride(leg, i);
		}
	}
	if (morning.missedInView) {
		builder.miss(morning.missedInView);
	}
	return builder.finish();
};

/** How far through a walk they are. */
export const walkShare = ({ from, to }: WalkPhase, seconds: number): number => {
	"worklet";
	return clamp((seconds - from - WALK_AFTER) / (to - from - WALK_AFTER), 0, 1);
};

/** How long trains take to get up to speed, and to brake. */
const SPEED_UP_SECONDS = 0.75;
const BRAKE_SECONDS = 0.9;
/** How sharply trains slow into view, and speed up out of it. */
const RUN_ON_POWER = 2.4;

/** How much of a ramp's distance is done, gaining speed with no jolt. */
const ramp = (share: number): number => {
	"worklet";
	return share ** 3 - share ** 4 / 2;
};

/** How much of a run is done. It pulls away, cruises and brakes. */
const runShare = (seconds: number, length: number): number => {
	"worklet";
	const share = clamp(seconds / length, 0, 1);
	const up = Math.min(0.45, SPEED_UP_SECONDS / length);
	const down = Math.min(0.5, BRAKE_SECONDS / length);
	const whole = 1 - up / 2 - down / 2;
	if (share < up) {
		return (up * ramp(share / up)) / whole;
	}
	if (share > 1 - down) {
		return 1 - (down * ramp((1 - share) / down)) / whole;
	}
	return (share - up / 2) / whole;
};

/** Metres along its track, or nothing while it's out of sight. */
export const metresAt = (
	{ appears, gone, halts, leaves }: Train,
	seconds: number
): number | undefined => {
	"worklet";
	const [first] = halts;
	if (seconds < appears || seconds > gone) {
		return;
	}
	if (seconds < first.from) {
		const left = (first.from - seconds) / APPROACH_SECONDS;
		return first.at - RUN_ON_METRES * left ** RUN_ON_POWER;
	}
	let i = halts.length - 1;
	while (halts[i].from > seconds) {
		i -= 1;
	}
	const halt = halts[i];
	const next = halts.at(i + 1);
	if (i === halts.length - 1 || !next) {
		const share = clamp((seconds - leaves) / DEPART_SECONDS, 0, 1);
		return halt.at + RUN_ON_METRES * share ** RUN_ON_POWER;
	}
	const share = runShare(seconds - halt.to, next.from - halt.to);
	return halt.at + (next.at - halt.at) * share;
};
