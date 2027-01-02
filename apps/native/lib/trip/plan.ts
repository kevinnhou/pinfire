/** Works out which train a trip comes down to, from the timetable. */
import { isKnown } from "@pinfire/trips/limits";
import type { UsualTrain } from "@pinfire/trips/suggest";
import { followUsual } from "@pinfire/trips/suggest";
import { fromSydney, MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";
import type { Trip } from "@pinfire/trips/trip";

import { minuteOf } from "../clock";
import type { Journey } from "../journey";
import type { Settings } from "../settings";
import { isStation } from "../station-index";
import type { Find } from "./find-journeys";
import type { Option, Query, Results } from "./options";
import {
	byArrival,
	canCatch,
	checkChanges,
	decide,
	optionsAmong,
	searchTrains,
	toOption,
} from "./options";

/** The train to catch, and what the rider needs to know about it. */
export interface Plan extends UsualTrain<Option> {
	/** There's no backup because what leaves after it couldn't be looked up. */
	backupIsUnchecked: boolean;
	/**
	 * - `usual`: the train the rider always catches
	 * - `safe`: the one the app picked
	 * - `too-late`: the first there is, as none gets in on time
	 */
	pick: "safe" | "too-late" | "usual";
	/** The one they'd get without picking any. Nothing if a search for it failed. */
	suggested?: Option;
	/** The ones around it, one a minute, in order. */
	trains: Option[];
	/** The rider's usual train doesn't run on this day. */
	usualIsMissing: boolean;
}

/** No train, and whether that's down to the rider's own settings. */
export interface NoPlan {
	pick: "none";
	ruledOut: boolean;
}

export type PlannedTrip = Pick<Trip, "from" | "goal" | "to" | "usual">;

const DAY_MINUTES = 24 * 60;
/** How many trains to list before the safe one, and after it. */
const LISTED = { after: 3, before: 2 };

const byDeparture = (a: Journey, b: Journey) => a.departs - b.departs;

/** The usual train's moment closest to the trip's time, such as 8:12 that day. */
const momentOf = (usual: number, run: number) => {
	const clock = toSydney(run) / MINUTE_MS;
	const ahead = (((usual - clock) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
	const closest = ahead > DAY_MINUTES / 2 ? ahead - DAY_MINUTES : ahead;
	// By the clock, as the night may have an hour more or less.
	return fromSydney((clock + closest) * MINUTE_MS);
};

/** The trains either side of one, with the one they're on always among them. */
const listAround = (
	options: readonly Option[],
	middle: Option,
	followed: Option
): Option[] => {
	const byMinute = new Map<number, Option>();
	for (const option of [followed, middle, ...[...options].sort(byArrival)]) {
		const minute = minuteOf(option.departs);
		if (!byMinute.has(minute)) {
			byMinute.set(minute, option);
		}
	}
	const all = [...byMinute.values()].sort(byDeparture);
	const at = all.findIndex(
		({ departs }) => minuteOf(departs) === minuteOf(middle.departs)
	);
	return all.filter(
		(option, index) =>
			option === followed ||
			(index >= at - LISTED.before && index <= at + LISTED.after)
	);
};

/** With this many known after the usual train, its backup is there too. */
const ENOUGH_AFTER = 2;

/** The rider's usual train on the day. */
interface Usual {
	/** What leaves after it, past the options there already are. */
	after: Option[];
	/** What leaves after it couldn't be looked up. */
	isCutShort: boolean;
	/** Nothing if it doesn't run that day. */
	train?: Option;
}

/** Rejects if a failed search is why it can't be found. */
const findUsual = async (
	usual: number,
	{ found, options }: Results,
	query: Query
): Promise<Usual> => {
	const { find, from, run, to } = query;
	const at = momentOf(usual, run);
	const leavesThen = ({ departs }: Journey) =>
		minuteOf(departs) === minuteOf(at);
	const listed = [...options].sort(byArrival).find(leavesThen);
	const isAfter = ({ departs }: Journey) => minuteOf(departs) > minuteOf(at);
	// Picking a listed train doesn't keep the rider waiting.
	if (listed && options.filter(isAfter).length >= ENOUGH_AFTER) {
		return { after: [], isCutShort: false, train: listed };
	}

	const [search] = await Promise.allSettled([
		find({ at, from, kind: "depart-around", to }),
	]);
	const isCutShort = search.status === "rejected";
	const later = isCutShort ? [] : search.value;
	// Their own train may go past their settings, or leave at a time far from the
	// one they set.
	const train = [...found, ...later]
		.filter(({ legs }) => isKnown(legs, isStation))
		.sort(byArrival)
		.find(leavesThen);
	if (isCutShort && !train) {
		throw search.reason;
	}
	return {
		after: optionsAmong(later, query),
		isCutShort,
		train: listed ?? (train && toOption(train)),
	};
};

type Choice = Pick<Plan, "pick" | "suggested"> & { options: Option[] };

/** The train the app would pick, or the first there is when none is in time. */
const choose = async (
	{ failure, options }: Results,
	query: Query
): Promise<Choice> => {
	if (failure) {
		throw failure.reason;
	}
	const decided = await decide(options, query);
	const [first] = [...decided.options].sort(byArrival);
	return {
		options: decided.options,
		pick: decided.suggestion ? "safe" : "too-late",
		suggested: decided.suggestion?.journey ?? first,
	};
};

/**
 * Searches as often as the trip needs: again just after the last train in time,
 * to see what missing it costs, from the rider's usual train, and from each
 * tight change that matters. Rejects with the reason if the timetable can't be
 * reached. It never suggests a train that left before `earliest`.
 */
export const planTrip = async (
	{ from, goal: { kind }, to, usual }: PlannedTrip,
	run: number,
	settings: Settings,
	find: Find,
	earliest = 0
): Promise<NoPlan | Plan> => {
	const query: Query = { earliest, find, from, kind, run, settings, to };
	const results = await searchTrains(query);
	const theirs =
		usual === undefined ? null : await findUsual(usual, results, query);

	// Without a check, it can only say that there wasn't one.
	const follow = (train: Option) =>
		checkChanges(train, query).catch(() => train);
	const following = theirs?.train && follow(theirs.train);
	const choosing = choose(results, query);
	// The rider still hears about their own train when nothing can be suggested.
	const { options, pick, suggested }: Choice = following
		? await choosing.catch(() => ({ options: results.options, pick: "usual" }))
		: await choosing;
	const followed = await (following ?? (suggested && follow(suggested)));
	if (!followed) {
		const ruledOut = results.found.some((journey) => canCatch(journey, query));
		return { pick: "none", ruledOut };
	}

	const near = theirs ? [...options, ...theirs.after] : options;
	const outlook = followUsual(followed, near, kind, run, settings);
	return {
		...outlook,
		backupIsUnchecked: theirs?.isCutShort === true && !outlook.backup,
		pick: theirs?.train ? "usual" : pick,
		suggested,
		trains: listAround(options, suggested ?? followed, followed),
		usualIsMissing: theirs !== null && !theirs.train,
	};
};
