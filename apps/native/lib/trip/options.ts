/** Finds the trains a trip could take, and which one the app would pick. */

import type { Journey, Ride, Walk } from "@pinfire/trips/journey";
import {
	arrivalIfChangeMissed,
	isKnown,
	isWithin,
	tightChanges,
} from "@pinfire/trips/limits";
import type { Suggestion } from "@pinfire/trips/suggest";
import { isStillAhead, suggest } from "@pinfire/trips/suggest";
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
	/** One that didn't work, if the app can't pick a train without it. */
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

/** The ones a rider could still take after missing any of these. */
export const stillAhead = (
	options: readonly Option[],
	missed: readonly Option[]
): Option[] =>
	options.filter((option) =>
		missed.every((train) => isStillAhead(option, train))
	);

/**
 * Whether the first of these to arrive is known. One that leaves later can still
 * get there before it, but not if even the quickest so far would be too late.
 */
export const isFirstKnown = (
	ahead: readonly Option[],
	{ found, options }: Results
): boolean => {
	const first = Math.min(...ahead.map(({ arrives }) => arrives));
	const last = Math.max(...found.map(({ departs }) => departs));
	const quickest = Math.min(
		...options.map(({ arrives, departs }) => arrives - departs)
	);
	return ahead.length > 0 && last + MINUTE_MS + quickest >= first;
};

/** Past this many, it's the rider's settings that rule them out. */
const MOST_LOOKED_AT = 20;

interface Look {
	/** The ones it's looking for the first of. */
	ahead: (results: Results) => Option[];
	at: number;
	/** What other searches gave, to tell how quick a train can be. */
	known?: readonly Option[];
}

/**
 * The trains that leave from a moment on. A search only gives a few, which can be
 * minutes apart or not ones the rider would take. So it carries on from the last
 * until it's known which of those `ahead` gets there first.
 *
 * Rejects if the first search fails. If a later one does, that only counts while
 * there's nothing `ahead`.
 */
export const searchFrom = async (
	{ ahead, at, known = [] }: Look,
	query: Query,
	before: Journey[] = []
): Promise<Results> => {
	const { find, from, to } = query;
	const [search] = await Promise.allSettled([
		find({ at, from, kind: "depart-around", to }),
	]);
	const isFailed = search.status === "rejected";
	if (isFailed && before.length === 0) {
		throw search.reason;
	}
	const more = isFailed ? [] : search.value;
	const found = [...before, ...more];
	const results = { found, options: optionsAmong(found, query) };
	const those = ahead(results);
	if (isFailed) {
		return those.length > 0 ? results : { ...results, failure: search };
	}
	const last = Math.max(...more.map(({ departs }) => departs));
	const isDone =
		last < at ||
		found.length >= MOST_LOOKED_AT ||
		isFirstKnown(those, { found, options: [...known, ...results.options] });
	return isDone
		? results
		: searchFrom({ ahead, at: last + MINUTE_MS, known }, query, found);
};

/** When the rider gets there on the next one, if they miss a ride. */
const arrivalAfterMissing = async (
	ride: Ride,
	query: Query
): Promise<number> => {
	const after = ({ options }: Results) =>
		options.filter(({ departs }) => minuteOf(departs) > minuteOf(ride.departs));
	const results = await searchFrom(
		{ ahead: after, at: ride.departs + MINUTE_MS },
		{ ...query, from: ride.from }
	);
	if (results.failure) {
		throw results.failure.reason;
	}
	return Math.min(
		Number.POSITIVE_INFINITY,
		...after(results).map(({ arrives }) => arrives)
	);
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
	inTime: readonly Option[],
	before: readonly Journey[],
	deadline: number
): number => {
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
	const inTime = early.filter(({ arrives }) => arrives <= deadline);
	const at = Math.max(earliest, searchAfter(inTime, before, deadline));
	// Each round of searches is a second the rider waits, so these share one.
	const [checked, after] = await Promise.allSettled([
		decide(early, query),
		searchFrom(
			{
				ahead: ({ options }) => stillAhead(options, inTime),
				at,
				known: early,
			},
			query
		),
	]);
	const later: Results =
		after.status === "fulfilled"
			? after.value
			: { failure: after, found: [], options: [] };
	return {
		failure: checked.status === "rejected" ? checked : later.failure,
		found: [...before, ...later.found],
		options: [
			...(checked.status === "fulfilled" ? checked.value.options : early),
			...later.options,
		],
	};
};

/** From just before the time they set, until the closest and its backup. */
const searchAround = async (query: Query): Promise<Results> => {
	const { earliest, kind, run, settings } = query;
	// Until there's one after the time, the next could still be the closest.
	const isReached = (options: readonly Option[]) =>
		options.some(({ departs }) => departs >= run);
	const ahead = ({ options }: Results) => {
		const closest = suggest(options, kind, run, { early: settings.early });
		return closest && "safe" in closest && isReached(options)
			? stillAhead(options, [closest.safe])
			: [];
	};
	const results = await searchFrom(
		{ ahead, at: Math.max(earliest, run - settings.early * MINUTE_MS) },
		query
	);
	return isReached(results.options)
		? { ...results, failure: undefined }
		: results;
};

/**
 * The trains around the time they set. Rejects if the first search fails, as
 * there's nothing to go on.
 */
export const searchTrains = (query: Query): Promise<Results> =>
	query.kind === "arrive-by" ? searchArrivingBy(query) : searchAround(query);
