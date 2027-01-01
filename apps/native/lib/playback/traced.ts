/** Finds the track for a whole morning, before any of it is drawn. */
import { connectionsOf } from "@pinfire/trips/limits";
import type { Morning, Ride, Walk } from "./morning";
import type { Route } from "./route";
import { routeOf } from "./route";
import { isStation } from "./stations";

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

/**
 * Nothing if part of it can't be drawn, such as a station the app doesn't have.
 * It can still be a good way to go, so that only rules out playing it.
 */
export const trace = (morning: Morning): TracedMorning | undefined => {
	const { legs: timed } = connectionsOf(morning.legs);
	const legs = timed.flatMap((leg) => traceLeg(leg) ?? []);
	const { leaves, missed } = morning;
	const inView = missed && missed.departs >= leaves ? missed : undefined;
	const missedInView = inView && traceRide(inView);
	const isWhole =
		legs.length === morning.legs.length &&
		Boolean(missedInView) === Boolean(inView);
	return isWhole ? { ...morning, legs, missedInView } : undefined;
};
