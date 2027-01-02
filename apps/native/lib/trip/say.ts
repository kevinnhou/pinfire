import { clockTime, minuteOf } from "../clock";
import { stationName } from "../station-index";
import type { Found, TripAnswer } from "./answer";
import type { Leave } from "./leave";
import type { Plan } from "./plan";
import type { Failure } from "./search";
import type { Words } from "./words";
import {
	arriving,
	breaksWords,
	duration,
	planWords,
	tightChangeWords,
	trainTime,
} from "./words";

interface Said {
	headline: string;
	words: Words[];
}

const plain = (text: string): Words => ({ text });

/** More sentences, after the first. */
const then = (...sentences: string[]): Words[] =>
	sentences.filter(Boolean).map((text) => plain(` ${text}`));

const FAILED: Record<Failure, string> = {
	network: "Check your network, then try again.",
	slow: "It's taking too long. Try again in a moment.",
	timetable: "Can't reach the timetable. Try again in a moment.",
};

/** Once the train has gone. The app can't tell whether the rider is on it. */
const sayLeft = (
	{ journey }: Plan,
	{ run, trip: { to, when } }: Found,
	now: number
): Said => {
	const isOnTheWay = minuteOf(now) < minuteOf(journey.arrives);
	return {
		headline: `The ${trainTime(journey)} has left`,
		words: isOnTheWay
			? [
					...arriving(journey, when.goal, run),
					plain("."),
					...then(tightChangeWords(journey, when.goal, run, now)),
				]
			: [
					plain(
						`It was due at ${stationName(to)} at ${clockTime(journey.arrives)}.`
					),
				],
	};
};

const sayLeave = (
	plan: Plan,
	{ run, trip: { from, when } }: Found,
	{ at, stage, travel }: Leave,
	now: number
): Said => ({
	headline: stage === "now" ? "Leave now" : `Leave by ${clockTime(at)}`,
	words: [
		...planWords(plan, when, run),
		...then(
			tightChangeWords(plan.journey, when.goal, run, now),
			breaksWords(plan),
			travel.isGuess
				? `Allows ${duration(travel.minutes)} to get to ${stationName(from)}.`
				: ""
		),
	],
});

const sayFound = (
	found: Found,
	{ now, toCatch }: Pick<TripAnswer, "now" | "toCatch">
): Said => {
	if (toCatch) {
		const { leave, plan } = toCatch;
		return leave.stage === "left"
			? sayLeft(plan, found, now)
			: sayLeave(plan, found, leave, now);
	}
	const isRuledOut = found.plan.pick === "none" && found.plan.ruledOut;
	return {
		headline: "No trains then",
		words: [
			plain(
				isRuledOut
					? "Your settings rule out every one."
					: "Try another time or day."
			),
		],
	};
};

export const say = ({
	failure,
	now,
	run,
	shown,
	toCatch,
}: Pick<TripAnswer, "failure" | "now" | "run" | "shown" | "toCatch">): Said => {
	if (run === undefined) {
		return {
			headline: "Too late for that",
			words: [plain("Pick a later time.")],
		};
	}
	if (!shown) {
		return failure
			? { headline: "Can't get trains", words: [plain(FAILED[failure])] }
			: { headline: "Finding trains", words: [] };
	}
	const { headline, words } = sayFound(shown, { now, toCatch });
	const checked = failure
		? then(`Last checked at ${clockTime(shown.at)}.`, FAILED[failure])
		: [];
	return { headline, words: [...words, ...checked] };
};
