/** When to set off for a train. It all goes by the minutes a clock shows. */

import type { Journey } from "@pinfire/trips/journey";
import { firstRide } from "@pinfire/trips/journey";
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { minuteOf } from "../clock";
import type { Settings } from "../settings";

interface ToCatch {
	journey: Journey;
	/** How long before it goes to be at the station, in minutes. */
	spare: number;
}
type TravelSettings = Pick<Settings, "travel" | "travelTime">;

/** How long the rider takes to get to their station. */
export interface Travel {
	/** Where they are should count by now, but it's the time from their settings. */
	isGuess: boolean;
	minutes: number;
}

/** When to leave, and how close that is. */
export interface Leave {
	at: number;
	/**
	 * - `before`: there's still time
	 * - `now`: until the train goes
	 * - `left`: the train has gone, with or without the rider
	 */
	stage: "before" | "left" | "now";
	travel: Travel;
}

/** Where the rider is now says little about where they'll leave from later. */
const SOON_MINUTES = 60;
/** Any longer and the rider isn't where this trip starts from. */
const LONGEST_MINUTES = 60;

export const hasLeft = ({ legs }: Pick<Journey, "legs">, now: number) =>
	minuteOf(now) > minuteOf(firstRide(legs).departs);

const leaveAt = ({ journey, spare }: ToCatch, minutes: number) =>
	(minuteOf(journey.departs) - spare - minutes) * MINUTE_MS;

/**
 * How they get to the station, once the time it takes from where they are counts.
 * Until they're about to leave, it's the time from their settings.
 */
export const travelModeFor = (
	train: ToCatch,
	{ travel, travelTime }: TravelSettings,
	now: number
): Exclude<Settings["travel"], "set"> | undefined => {
	const isSoon = leaveAt(train, travelTime) - now <= SOON_MINUTES * MINUTE_MS;
	return travel !== "set" && isSoon && !hasLeft(train.journey, now)
		? travel
		: undefined;
};

/** `estimate` is how many minutes it takes from where they are, once it counts. */
export const leaveFor = (
	train: ToCatch,
	settings: TravelSettings,
	now: number,
	estimate?: number
): Leave => {
	const isNear = estimate !== undefined && estimate <= LONGEST_MINUTES;
	const minutes = isNear ? estimate : settings.travelTime;
	const counts = travelModeFor(train, settings, now) !== undefined;
	const at = leaveAt(train, minutes);
	let stage: Leave["stage"] = now < at ? "before" : "now";
	if (hasLeft(train.journey, now)) {
		stage = "left";
	}
	return {
		at,
		stage,
		travel: { isGuess: counts && !isNear, minutes },
	};
};
