/** What the app knows about a trip, and how sure it can be of it. */
import type { Trip } from "@pinfire/trips/trip";

import type { PlanSettings } from "../settings";
import type { Leave } from "./leave";
import { hasLeft } from "./leave";
import type { NoPlan, Plan } from "./plan";
import type { Failure } from "./search";
import { KEEP_MS } from "./search";

/** What a plan is worked out from. */
export interface Question {
	run: number;
	settings: PlanSettings;
	trip: Trip;
}

/** A question to put to the timetable. */
export interface Request extends Question {
	/** Counts up each time the same thing is asked again on purpose. */
	attempt: number;
	/** Trains before this had gone when the rider chose, so none is suggested. */
	earliest: number;
}

/** A plan, with what it was worked out from. */
export interface Found extends Question {
	/** When it was found. */
	at: number;
	plan: NoPlan | Plan;
}

/** How a search went. */
export interface Outcome {
	/** When it was started. */
	askedAt: number;
	failure?: Failure;
	/** The last plan there was, which a failed search doesn't take away. */
	found?: Found;
	request: Request;
}

export interface Answer {
	/** For the trip as it is now. Only this one is safe to pick or change from. */
	current?: Found;
	/** Why the last look didn't work. */
	failure?: Failure;
	/** Why it only worked in part. */
	gap?: Failure;
	isSearching: boolean;
	/** What to show: the current one, or the last one until the next is found. */
	shown?: Found;
}

/** What's known about one trip right now. */
export interface TripAnswer extends Answer {
	now: number;
	retry: () => void;
	/** Nothing once the time it's for has passed. */
	run: number | undefined;
	/** The train shown, and when to leave for it. Nothing until there is one. */
	toCatch?: { leave: Leave; plan: Plan };
	trip: Trip;
}

const isSameQuestion = (a: Question, b: Question) =>
	a.trip === b.trip && a.run === b.run && a.settings === b.settings;

/** The train a plan comes down to, if it has one. */
export const planIn = (found: Found | undefined): Plan | undefined =>
	found && found.plan.pick !== "none" ? found.plan : undefined;

/**
 * Whether an answer can stay up until there's one for another question. It has to
 * be for the same way, with a train they could still catch.
 */
const canStandIn = (
	found: Found,
	{ trip: { from, to } }: Request,
	now: number
) =>
	found.trip.from === from &&
	found.trip.to === to &&
	!(found.plan.pick !== "none" && hasLeft(found.plan.journey, now));

/**
 * Whether to search again now that the rider is back: it failed, at least in
 * part, or it's old. Once it has been asked since, the answer stands.
 */
export const isOutOfDate = (
	{ askedAt, failure, found }: Outcome,
	backAt: number
): boolean => {
	const failed = failure ?? planIn(found)?.gap;
	const isOld = found !== undefined && backAt - found.at >= KEEP_MS;
	return askedAt < backAt && (failed !== undefined || isOld);
};

/** What there is to say to a request, from how the last search went. */
export const answerTo = (
	request: Request | null,
	last: Outcome | null,
	now: number
): Answer => {
	if (!(request && last)) {
		return { isSearching: request !== null };
	}
	const { found } = last;
	const isSearching = last.request !== request;
	// The app checks again by itself as time goes by. Until that works, or the
	// rider asks again, what went wrong still stands.
	const isNew =
		last.request.attempt !== request.attempt ||
		!isSameQuestion(last.request, request);
	const failure = isNew ? undefined : last.failure;
	if (found && isSameQuestion(found, request)) {
		const gap = isNew || failure ? undefined : planIn(found)?.gap;
		return { current: found, failure, gap, isSearching, shown: found };
	}
	const shown =
		isNew && found && canStandIn(found, request, now) ? found : undefined;
	return { failure, isSearching, shown };
};
