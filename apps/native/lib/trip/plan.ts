/** Works out which train a trip comes down to, from the timetable. */

import type { Journey } from "@pinfire/trips/journey";
import { ridesOf } from "@pinfire/trips/journey";
import { isKnown, isWithin } from "@pinfire/trips/limits";
import type { Followed } from "@pinfire/trips/suggest";
import { follow } from "@pinfire/trips/suggest";
import { fromSydney, MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";
import type { Train, Trip } from "@pinfire/trips/trip";
import { minuteOf, minuteOfDay } from "../clock";
import type { PlanSettings } from "../settings";
import { isStation } from "../station-index";
import { hasLeft } from "./leave";
import type { Option, Query, Results } from "./options";
import {
	byArrival,
	canCatch,
	checkChanges,
	decide,
	isFirstKnown,
	searchFrom,
	searchTrains,
	stillAhead,
	toOption,
} from "./options";
import type { Failure, Find } from "./search";
import { ifSearchFails, SearchError } from "./search";

/** The train to catch, and what the rider needs to know about it. */
export interface Plan extends Followed<Option> {
	/**
	 * Why a search failed that it could do without. Asking again may say more, such
	 * as what leaves after it when there's no backup.
	 */
	gap?: Failure;
	/** The train the rider picked doesn't run on this day. */
	ownIsMissing: boolean;
	/**
	 * - `own`: the train the rider picked
	 * - `safe`: the one the app picked
	 * - `too-late`: the first there is, as none gets in on time
	 */
	pick: "own" | "safe" | "too-late";
	/** The one they'd get without picking any. Nothing if a search for it failed. */
	suggested?: Option;
	/** The ones around it, in order. */
	trains: Option[];
}

/** No train, and whether that's down to the rider's own settings. */
export interface NoPlan {
	pick: "none";
	ruledOut: boolean;
}

const DAY_MINUTES = 24 * 60;
/** How many trains to list before the safe one, and after it. */
const LISTED = { after: 3, before: 2 };

const byDeparture = (a: Journey, b: Journey) => a.departs - b.departs;

/** What to keep of a train the rider picks, to find it again on another day. */
export const trainOf = ({ departs, legs }: Journey): Train => ({
	departs: minuteOfDay(departs),
	rides: ridesOf(legs).map(({ from, line }) => ({ from, line })),
});

/**
 * The same for any two journeys on one train. Others can leave in the same minute
 * and go a different way.
 */
export const trainKey = (journey: Journey): string =>
	JSON.stringify(trainOf(journey));

/**
 * What to keep of a trip once it's added. On a single day, the train they've just
 * seen is the one they're taking, unless it has gone since. Every week, only one
 * they picked is.
 */
export const tripToSave = (
	trip: Trip,
	plan: Plan | undefined,
	now: number
): Trip =>
	"date" in trip.when &&
	plan &&
	plan.pick !== "own" &&
	!hasLeft(plan.journey, now)
		? { ...trip, train: { ...trainOf(plan.journey), isSuggested: true } }
		: trip;

/** Whether a journey takes the same services as a train, as far as that's known. */
const isSameWay = ({ legs }: Journey, { rides }: Train): boolean => {
	const taken = ridesOf(legs);
	return (
		rides.length === 0 ||
		(rides.length === taken.length &&
			rides.every(
				({ from, line }, index) =>
					from === taken[index].from && line === taken[index].line
			))
	);
};

/** A train's moment closest to the trip's time, such as 8:12 that day. */
const momentOf = ({ departs }: Train, run: number) => {
	const clock = toSydney(run) / MINUTE_MS;
	const ahead = (((departs - clock) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
	const closest = ahead > DAY_MINUTES / 2 ? ahead - DAY_MINUTES : ahead;
	// By the clock, as the night may have an hour more or less.
	return fromSydney((clock + closest) * MINUTE_MS);
};

/**
 * The trains either side of one, with the one they're on always among them. Of the
 * rest, only the first to get there is listed for each minute.
 */
const listAround = (
	options: readonly Option[],
	suggested: Option,
	followed: Option
): Option[] => {
	const isOnIt = trainKey(suggested) === trainKey(followed);
	const middle = isOnIt ? followed : suggested;
	const all = isOnIt ? [followed] : [followed, suggested];
	const minutes = new Set(all.map(({ departs }) => minuteOf(departs)));
	for (const option of [...options].sort(byArrival)) {
		const minute = minuteOf(option.departs);
		if (!minutes.has(minute)) {
			minutes.add(minute);
			all.push(option);
		}
	}
	all.sort(byDeparture);
	const at = all.indexOf(middle);
	return all.filter(
		(option, index) =>
			option === followed ||
			(index >= at - LISTED.before && index <= at + LISTED.after)
	);
};

/** The train the rider picked, on the day. */
interface Own {
	/** What leaves after it, past the options there already are. */
	after: Option[];
	/** Nothing if it doesn't run that day. */
	train?: Option;
}

/** Rejects if a failed search is why it can't be found. */
const findOwn = async (
	picked: Train,
	{ found, options }: Results,
	query: Query
): Promise<Own> => {
	const at = momentOf(picked, query.run);
	const isAllowed = ({ legs }: Option) => isWithin(legs, query.settings);
	/**
	 * Another train can leave with it, so the one that goes the same way wins. When
	 * that doesn't tell, it's the first there of those within their settings.
	 */
	const ownAmong = (trains: readonly Option[]) => {
		const together = trains
			.filter(({ departs }) => minuteOf(departs) === minuteOf(at))
			.sort(
				(a, b) => Number(isAllowed(b)) - Number(isAllowed(a)) || byArrival(a, b)
			);
		return together.find((train) => isSameWay(train, picked)) ?? together[0];
	};
	// Their own may go past their settings, or leave far from the time they set.
	const toOptions = (journeys: readonly Journey[]) =>
		journeys.filter(({ legs }) => isKnown(legs, isStation)).map(toOption);

	const known = [...options, ...toOptions(found)];
	const ownWith = (more: readonly Journey[]): Option | undefined =>
		ownAmong([...known, ...toOptions(more)]);
	const listed = ownWith([]);
	// Picking a listed train doesn't keep the rider waiting.
	if (
		listed &&
		isSameWay(listed, picked) &&
		isFirstKnown(stillAhead(options, [listed]), { found, options })
	) {
		return { after: [], train: listed };
	}

	const ahead = (soFar: Results) => {
		const train = ownWith(soFar.found);
		return stillAhead(soFar.options, train ? [train] : []);
	};
	const searching = searchFrom({ ahead, at, known: options }, query);
	const search = await (listed
		? searching.catch(ifSearchFails<Results>({ found: [], options: [] }))
		: searching);
	return { after: search.options, train: ownWith(search.found) };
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
 * to see what missing it costs, from the rider's own train, and from each tight
 * change that matters. Rejects with the reason if the timetable can't be
 * reached. It never suggests a train that left before `earliest`.
 */
export const planTrip = async (
	{ from, to, train, when }: Trip,
	run: number,
	settings: PlanSettings,
	find: Find,
	earliest = 0
): Promise<NoPlan | Plan> => {
	const { kind } = when.goal;
	const failures: Failure[] = [];
	const query: Query = {
		earliest,
		find: (search) =>
			find(search).catch((error) => {
				if (error instanceof SearchError) {
					failures.push(error.failure);
				}
				throw error;
			}),
		from,
		kind,
		run,
		settings,
		to,
	};
	const results = await searchTrains(query);
	const own = train && (await findOwn(train, results, query));

	// Without a check, it can only say that there wasn't one.
	const check = (option: Option) =>
		checkChanges(option, query).catch(ifSearchFails(option));
	const choosing = choose(results, query);
	const [{ options, pick, suggested }, ownChecked] = await Promise.all([
		// The rider still hears about their own train when nothing can be suggested.
		own?.train
			? choosing.catch(
					ifSearchFails<Choice>({ options: results.options, pick: "own" })
				)
			: choosing,
		own?.train && check(own.train),
	]);
	const followed = ownChecked ?? (suggested && (await check(suggested)));
	if (!followed) {
		const ruledOut = results.found.some((journey) => canCatch(journey, query));
		return { pick: "none", ruledOut };
	}

	const near = own ? [...options, ...own.after] : options;
	const outlook = follow(followed, near, kind, run, settings);
	return {
		...outlook,
		// There's a plan, so whatever failed wasn't needed for it.
		gap: failures[0],
		ownIsMissing: own !== undefined && !own.train,
		pick: ownChecked ? "own" : pick,
		suggested,
		trains: listAround(options, suggested ?? followed, followed),
	};
};
