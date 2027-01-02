/** Finds the track for a whole morning, before any of it is drawn. */

import type { Ride, Walk } from "@pinfire/trips/journey";
import { connectionsOf } from "@pinfire/trips/limits";
import { isStation } from "../station-index";
import type { Morning } from "./morning";
import type { Route } from "./route";
import { routeOf } from "./route";

export interface TracedRide extends Ride {
	route: Route;
}

/** A morning that's ready to play. */
export interface TracedMorning extends Morning {
	legs: readonly (TracedRide | Walk)[];
	/** The train they miss, unless it's gone before they set off. */
	missedInView?: TracedRide;
}

const traceRide = (ride: Ride): TracedRide | undefined => {
	const route = routeOf(ride);
	return route && { ...ride, route };
};

const traceLeg = (leg: Ride | Walk): TracedRide | Walk | undefined => {
	if (leg.mode !== "walk") {
		return traceRide(leg);
	}
	return isStation(leg.from) && isStation(leg.to) ? leg : undefined;
};

/** The legs with their track. Nothing if any of them can't be drawn. */
export const traceLegs = (
	legs: Morning["legs"]
): TracedMorning["legs"] | undefined => {
	const traced = legs.flatMap((leg) => traceLeg(leg) ?? []);
	return traced.length === legs.length ? traced : undefined;
};

/**
 * Nothing if part of it can't be drawn, such as a station the app doesn't have.
 * It can still be a good way to go, so that only rules out playing it.
 */
export const trace = (morning: Morning): TracedMorning | undefined => {
	const { legs: timed } = connectionsOf(morning.legs);
	const legs = traceLegs(timed);
	const { leaves, missed } = morning;
	const inView = missed && missed.departs >= leaves ? missed : undefined;
	const missedInView = inView && traceRide(inView);
	if (!legs || Boolean(missedInView) !== Boolean(inView)) {
		return;
	}
	return { ...morning, legs, missedInView };
};
