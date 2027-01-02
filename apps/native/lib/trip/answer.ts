/** What the app knows about a trip, and how sure it can be of it. */
import type { Trip } from "@pinfire/trips/trip";

import type { PlanSettings } from "../settings";
import type { Failure } from "./find-journeys";
import type { Leave } from "./leave";
import type { NoPlan, Plan } from "./plan";

/** What a plan is worked out from. */
export interface Question {
	run: number;
	settings: PlanSettings;
	trip: Trip;
}

/** A plan, with what it was worked out from. */
export interface Found extends Question {
	/** When it was found. */
	at: number;
	plan: NoPlan | Plan;
}

/** How a search went. */
export interface Outcome<Q extends Question = Question> {
	failure?: Failure;
	/** The last plan there was, which a failed search doesn't take away. */
	found?: Found;
	question: Q;
}

export interface Answer {
	/** For the trip as it is now. Only this one is safe to pick or change from. */
	current?: Found;
	/** Why the last search didn't work. */
	failure?: Failure;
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
	/** The one shown, and when to leave for it. Nothing until there is one. */
	train?: { leave: Leave; plan: Plan };
	trip: Trip;
}

const isSameQuestion = (a: Question, b: Question) =>
	a.trip === b.trip && a.run === b.run && a.settings === b.settings;

const isSameWay = (a: Trip, b: Trip) => a.from === b.from && a.to === b.to;

/** What there is to say to a question, from how the last search went. */
export const answerTo = <Q extends Question>(
	question: Q | null,
	last: Outcome<Q> | null
): Answer => {
	if (!(question && last)) {
		return { isSearching: question !== null };
	}
	const isSearching = last.question !== question;
	const failure = isSearching ? undefined : last.failure;
	const { found } = last;
	if (found && isSameQuestion(found, question)) {
		return { current: found, failure, isSearching, shown: found };
	}
	const isStandIn =
		isSearching && found && isSameWay(found.trip, question.trip);
	return { failure, isSearching, shown: isStandIn ? found : undefined };
};

/** The train a plan comes down to, if it has one. */
export const planIn = (found: Found | undefined): Plan | undefined =>
	found && found.plan.pick !== "none" ? found.plan : undefined;
