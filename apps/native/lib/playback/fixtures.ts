/**
 * Real mornings to test with, from the timetable for Tuesday 5 January 2027.
 * Data: Transport for NSW, CC BY 4.0.
 */
import type { Ride, Walk } from "@pinfire/trips/journey";
import { lastOf } from "../last-of";
import type { Morning } from "./morning";
import type { TracedMorning } from "./traced";
import { trace } from "./traced";

type Time = `${number}:${number}:${number}`;

export const at = (time: Time): number =>
	Date.parse(`2027-01-05T${time}+11:00`);

const ride = (
	line: string,
	mode: Ride["mode"],
	platform: string,
	stops: readonly (readonly [station: string, arrives: Time, departs?: Time])[]
): Ride => {
	const [[from, departs]] = stops;
	const [to, arrives] = lastOf(stops);
	return {
		arrives: at(arrives),
		departs: at(departs),
		from,
		line,
		mode,
		platform,
		stops: stops.map(([station, arrival, departure = arrival]) => ({
			arrives: at(arrival),
			departs: at(departure),
			station,
		})),
		to,
	};
};

const walk = (
	from: string,
	to: string,
	[departs, arrives]: readonly [Time, Time],
	path: readonly (readonly [lat: number, lon: number])[]
): Walk => ({
	arrives: at(arrives),
	departs: at(departs),
	from,
	mode: "walk",
	path: path.map(([lat, lon]) => ({ lat, lon })),
	to,
});

const traced = (morning: Morning): TracedMorning => {
	const found = trace(morning);
	if (!found) {
		throw new Error("There's no track for this morning");
	}
	return found;
};

/** Pendle Hill to Town Hall, with a tight change at Central. */
export const TIGHT_CHANGE = traced({
	arriveBy: at("09:00:00"),
	leaves: at("07:37:00"),
	legs: [
		ride("T1", "train", "Platform 1", [
			["214530", "07:49:54"],
			["214520", "07:51:48", "07:52:18"],
			["214510", "07:54:00", "07:54:30"],
			["215020", "07:57:00", "07:58:00"],
			["214240", "08:00:30", "08:01:00"],
			["214110", "08:06:24", "08:06:54"],
			["213510", "08:12:12", "08:13:12"],
			["201510", "08:23:12", "08:23:42"],
			["200060", "08:27:42"],
		]),
		ride("T1", "train", "Platform 16", [
			["200060", "08:30:00"],
			["200070", "08:32:36"],
		]),
	],
	minutesLate: 0,
	reaches: at("07:47:00"),
	travel: "walk",
});

/** The same trip, 3 min late: the first train is gone, and two changes follow. */
export const MISSED_TRAIN = traced({
	arriveBy: at("09:00:00"),
	leaves: at("07:40:00"),
	legs: [
		ride("T5", "train", "Platform 1", [
			["214530", "08:06:30"],
			["214520", "08:08:30", "08:09:00"],
			["214510", "08:11:00"],
		]),
		ride("T1", "train", "Platform 1", [
			["214510", "08:17:30"],
			["215020", "08:20:00", "08:21:00"],
			["213510", "08:34:48", "08:35:48"],
			["201510", "08:46:18"],
		]),
		ride("T4", "train", "Platform 11", [
			["201510", "08:52:00"],
			["200060", "08:54:00", "08:55:00"],
			["200070", "08:57:00"],
		]),
	],
	minutesLate: 3,
	missed: TIGHT_CHANGE.legs.find((leg) => leg.mode !== "walk"),
	reaches: at("07:50:00"),
	travel: "walk",
});

/** From Gadigal station to Town Hall. */
const TOWN_HALL_WALK = [
	[-33.873_844, 151.209_042],
	[-33.873_476, 151.209_085],
	[-33.873_222, 151.208_719],
	[-33.873_044, 151.208_742],
	[-33.873_011, 151.208_729],
	[-33.872_753, 151.208_763],
	[-33.872_746, 151.208_774],
	[-33.872_738, 151.208_775],
	[-33.872_732, 151.208_721],
	[-33.872_746, 151.208_728],
	[-33.872_887, 151.208_706],
	[-33.872_903, 151.208_693],
	[-33.872_982, 151.208_755],
	[-33.873_046, 151.208_749],
	[-33.873_077, 151.208_746],
	[-33.873_087, 151.208_835],
	[-33.873_086, 151.208_827],
] as const;

/** Chatswood to Town Hall, on foot from Gadigal. */
export const WALK_AT_END = traced({
	arriveBy: at("09:00:00"),
	leaves: at("08:26:00"),
	legs: [
		ride("M1", "metro", "Platform 2", [
			["206710", "08:38:06"],
			["206516", "08:41:06", "08:41:42"],
			["206044", "08:43:18", "08:44:00"],
			["200046", "08:46:30", "08:47:06"],
			["200030", "08:48:48", "08:49:36"],
			["200066", "08:50:42"],
		]),
		walk("200066", "200070", ["08:50:42", "08:54:42"], TOWN_HALL_WALK),
	],
	minutesLate: 0,
	reaches: at("08:36:00"),
	travel: "walk",
});

/** The way back, with made-up times. */
export const WALK_AT_START = traced({
	leaves: at("17:20:00"),
	legs: [
		walk(
			"200070",
			"200066",
			["17:30:00", "17:34:00"],
			TOWN_HALL_WALK.toReversed()
		),
		ride("M1", "metro", "Platform 1", [
			["200066", "17:38:00"],
			["200030", "17:39:06", "17:39:54"],
			["200046", "17:41:36", "17:42:12"],
			["206044", "17:44:42", "17:45:24"],
			["206516", "17:47:00", "17:47:36"],
			["206710", "17:50:36"],
		]),
	],
	minutesLate: 0,
	reaches: at("17:30:00"),
	travel: "walk",
});

/** Clarendon to Central, 78 min on one train. */
export const LONG_RIDE = traced({
	arriveBy: at("09:00:00"),
	leaves: at("06:58:00"),
	legs: [
		ride("T1", "train", "Platform 1", [
			["275630", "07:10:12"],
			["275620", "07:12:48", "07:13:18"],
			["275610", "07:16:00", "07:18:30"],
			["276520", "07:21:30", "07:22:00"],
			["276510", "07:26:00", "07:26:30"],
			["276220", "07:30:00", "07:30:30"],
			["276310", "07:33:30", "07:34:00"],
			["214820", "07:36:42", "07:37:12"],
			["214810", "07:39:48", "07:40:48"],
			["214710", "07:44:18", "07:44:48"],
			["214610", "07:47:00", "07:47:30"],
			["214530", "07:49:24", "07:49:54"],
			["214520", "07:51:48", "07:52:18"],
			["214510", "07:54:00", "07:54:30"],
			["215020", "07:57:00", "07:58:00"],
			["214240", "08:00:30", "08:01:00"],
			["214110", "08:06:24", "08:06:54"],
			["213510", "08:12:12", "08:13:12"],
			["201510", "08:23:12", "08:23:42"],
			["200060", "08:27:42"],
		]),
	],
	minutesLate: 0,
	reaches: at("07:08:00"),
	travel: "walk",
});

/** Wentworthville to Central, changing to a Blue Mountains train. */
export const INTERCITY = traced({
	leaves: at("08:27:00"),
	legs: [
		ride("T5", "train", "Platform 1", [
			["214520", "08:39:00"],
			["214510", "08:41:00", "08:41:30"],
			["215020", "08:44:00"],
		]),
		ride("BMT", "intercity", "Platform 1", [
			["215020", "08:50:06"],
			["213510", "09:03:30", "09:04:30"],
			["200060", "09:17:12"],
		]),
	],
	minutesLate: 0,
	reaches: at("08:37:00"),
	travel: "walk",
});

/** A synthetic connection. The walk starts five minutes after the Metro arrives. */
export const WALK_TO_CHANGE = traced({
	...WALK_AT_END,
	arriveBy: at("09:05:00"),
	legs: [
		WALK_AT_END.legs[0],
		walk("200066", "200070", ["08:55:42", "08:59:42"], TOWN_HALL_WALK),
		ride("T1", "train", "Platform 2", [
			["200070", "08:59:42"],
			["200060", "09:02:42"],
		]),
	],
});

export const MORNINGS = {
	INTERCITY,
	LONG_RIDE,
	MISSED_TRAIN,
	TIGHT_CHANGE,
	WALK_AT_END,
	WALK_AT_START,
	WALK_TO_CHANGE,
};
