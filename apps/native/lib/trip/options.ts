/** Finds the trains a trip could take, and which one the app would pick. */

import type { Journey, Ride, Walk } from "@pinfire/trips/journey";
import {
	arrivalIfChangeMissed,
	isKnown,
	isWithin,
	tightChanges,
} from "@pinfire/trips/limits";
import type { Suggestion } from "@pinfire/trips/suggest";
import { suggest } from "@pinfire/trips/suggest";
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { Goal } from "@pinfire/trips/trip";
import { minuteOf } from "../clock";
import type { PlanSettings } from "../settings";
import { isStation } from "../station-index";
import type { Find } from "./search";

/** A journey, and when the rider gets there if they miss a tight change. */
export interface Option extends Journey {
	/** The same for each ride after a tight change. Empty until looked up. */
	arrivalsIfMissed: ReadonlyMap<Ride | Walk, number>;
	/** At worst, if there's more than one. */
	arrivesIfChangeMissed: number | null;
}

/** What the rider wants to know, and where to look it up. */
export interface Query {
	/** Trains before this have gone. */
	earliest: number;
	find: Find;
	from: string;
	kind: Goal["kind"];
	/** The moment they set. */
	run: number;
	settings: PlanSettings;
	to: string;
}

/** What the searches gave. */
export interface Results {
	/** One that didn't work. The app can't pick a train without them all. */
	failure?: PromiseRejectedResult;
	found: Journey[];
	/** The ones the rider would take. */
	options: Option[];
}

export const byArrival = (a: Journey, b: Journey) => a.arrives - b.arrives;

export const toOption = (journey: Journey): Option => ({
	...journey,
	arrivalsIfMissed: new Map(),
	arrivesIfChangeMissed: null,
});

export const canCatch = (
	{ departs, legs }: Journey,
	{ earliest }: Query
): boolean => departs >= earliest && isKnown(legs, isStation);

export const optionsAmong = (
	journeys: readonly Journey[],
	query: Query
): Option[] =>
	journeys
		.filter(
			(journey) =>
				canCatch(journey, query) && isWithin(journey.legs, query.settings)
		)
		.map(toOption);

/** When the rider gets there on the next one, if they miss a ride. */
const arrivalAfterMissing = async (
	ride: Ride,
	query: Query
): Promise<number> => {
	const next = await query.find({
		at: ride.departs + MINUTE_MS,
		from: ride.from,
		kind: "depart-around",
		to: query.to,
	});
	const arrivals = optionsAmong(next, query)
		.filter(({ departs }) => minuteOf(departs) > minuteOf(ride.departs))
		.map(({ arrives }) => arrives);
	return Math.min(Number.POSITIVE_INFINITY, ...arrivals);
};

/** Looks up what missing its tight changes means, unless that's known. */
export const checkChanges = async (
	option: Option,
	query: Query
): Promise<Option> => {
	const rides = tightChanges(option.legs).flatMap(({ ride }) =>
		ride.mode === "walk" ? [] : [ride]
	);
	if (rides.length === 0 || option.arrivesIfChangeMissed !== null) {
		return option;
	}
	const arrivals = new Map<Ride | Walk, number>(
		await Promise.all(
			rides.map(
				async (ride) => [ride, await arrivalAfterMissing(ride, query)] as const
			)
		)
	);
	return {
		...option,
		arrivalsIfMissed: arrivals,
		arrivesIfChangeMissed: arrivalIfChangeMissed(
			option.legs,
			(ride) => arrivals.get(ride) ?? Number.POSITIVE_INFINITY
		),
	};
};

/** With the time they like to have where they get off. */
const deadlineOf = ({ kind, run, settings }: Query) =>
	kind === "arrive-by" ? run - settings.arriveEarly * MINUTE_MS : run;

/** What the app picks, once every tight change that could matter is checked. */
export const decide = async (
	options: Option[],
	query: Query
): Promise<{ options: Option[]; suggestion?: Suggestion<Option> }> => {
	const { kind, run, settings } = query;
	const answer =
		suggest(options, kind, deadlineOf(query), settings) ??
		// Arriving as early as they like isn't possible, but on time is.
		suggest(options, kind, run, settings);
	if (!(answer && "unchecked" in answer)) {
		return { options, suggestion: answer };
	}
	const { unchecked } = answer;
	const checked = await Promise.all(
		options.map((option) =>
			unchecked.includes(option) ? checkChanges(option, query) : option
		)
	);
	return decide(checked, query);
};

/** Long enough before a deadline to find the first train that misses it. */
const LOOK_BACK_MS = 2 * 60 * MINUTE_MS;

/** When to look from to see what comes after the last train in time. */
const searchAfter = (
	options: readonly Option[],
	before: readonly Journey[],
	deadline: number
): number => {
	const inTime = options.filter(({ arrives }) => arrives <= deadline);
	if (inTime.length > 0) {
		return Math.max(...inTime.map(({ departs }) => departs)) + MINUTE_MS;
	}
	if (before.length > 0) {
		// The rider's settings rule these out. Any that leave later get there late.
		const lengths = before.map(({ arrives, departs }) => arrives - departs);
		return deadline - Math.min(...lengths);
	}
	return deadline - LOOK_BACK_MS;
};

/** Every train around a deadline, and the ones just after the last in time. */
const searchArrivingBy = async (query: Query): Promise<Results> => {
	const { earliest, find, from, to } = query;
	const deadline = deadlineOf(query);
	const before = await find({ at: deadline, from, kind: "arrive-by", to });
	const early = optionsAmong(before, query);
	const at = Math.max(earliest, searchAfter(early, before, deadline));
	// Each round of searches is a second the rider waits, so these share one.
	const [checked, after] = await Promise.allSettled([
		decide(early, query),
		find({ at, from, kind: "depart-around", to }),
	]);
	const later = after.status === "fulfilled" ? after.value : [];
	return {
		failure: [checked, after].find((search) => search.status === "rejected"),
		found: [...before, ...later],
		options: [
			...(checked.status === "fulfilled" ? checked.value.options : early),
			...optionsAmong(later, query),
		],
	};
};

/** With this many known after a train, its backup is among them. */
export const ENOUGH_AFTER = 2;

/** From just before the time they set, until the closest and its backup. */
const searchAround = async (query: Query): Promise<Results> => {
	const { earliest, find, from, kind, run, settings, to } = query;
	const at = Math.max(earliest, run - settings.early * MINUTE_MS);
	const found = await find({ at, from, kind, to });
	const options = optionsAmong(found, query);
	const after = options.filter(({ departs }) => departs >= run);
	// The closest may be the first of these, which leaves the rest behind it.
	if (found.length === 0 || after.length > ENOUGH_AFTER) {
		return { found, options };
	}
	// Each search gives a few trains. Where they're minutes apart, those can all
	// leave before the time they set.
	const last = Math.max(...found.map(({ departs }) => departs));
	const [search] = await Promise.allSettled([
		find({ at: Math.max(run, last + MINUTE_MS), from, kind, to }),
	]);
	if (search.status === "rejected") {
		return { failure: search, found, options };
	}
	return {
		found: [...found, ...search.value],
		options: [...options, ...optionsAmong(search.value, query)],
	};
};

/**
 * The trains around the time they set. Rejects if the first search fails, as
 * there's nothing to go on.
 */
export const searchTrains = (query: Query): Promise<Results> =>
	query.kind === "arrive-by" ? searchArrivingBy(query) : searchAround(query);
