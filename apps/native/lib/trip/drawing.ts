/** Which lines the map draws: a trip's, the whole network's or none. */
import { ridesOf } from "@pinfire/trips/journey";
import type { MapNetwork } from "@/modules/rail-overlay";
import { playbackNetwork } from "../playback/overlay";
import type { TracedRide } from "../playback/traced";
import { traceLegs } from "../playback/traced";
import type { Option } from "./options";

/** How a trip goes, if it's been found and there is one. */
export type Way = Option | "finding" | "none";

/** The track a trip takes. */
export interface Route {
	/** The same for every train that runs this way. */
	key: string;
	rides: readonly TracedRide[];
}

export type Drawing = Route | "network" | "nothing";

const routeKey = ({ legs }: Option) =>
	ridesOf(legs)
		.map(({ line, stops }) =>
			[line, ...stops.map(({ station }) => station)].join(",")
		)
		.join(" ");

/** Each train on the way with its track. Nothing if the app has none for one. */
export const tracedRides = ({ legs }: Option): TracedRide[] | undefined =>
	traceLegs(ridesOf(legs))?.filter((leg) => leg.mode !== "walk");

/** The lines and stations of a trip. Its labels name the stations it uses. */
export const tripNetwork = (legs: readonly TracedRide[]): MapNetwork => {
	const network = playbackNetwork({ legs });
	return {
		...network,
		stations: network.stations.map((station) => ({
			...station,
			hidesName: station.isHub,
		})),
	};
};

/**
 * What to draw next, from what's drawn now. The whole network is only for when
 * there's no trip.
 */
export const drawingFor = (way: Way | undefined, drawn: Drawing): Drawing => {
	if (!way) {
		return "network";
	}
	if (way === "finding") {
		// Taking lines off to put others up is slow, so the last ones stay.
		return drawn;
	}
	if (way === "none") {
		return "nothing";
	}
	const key = routeKey(way);
	if (typeof drawn === "object" && drawn.key === key) {
		return drawn;
	}
	const rides = tracedRides(way);
	return rides ? { key, rides } : "nothing";
};
