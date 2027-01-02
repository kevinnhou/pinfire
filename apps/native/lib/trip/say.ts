import { clockTime, minuteOf } from "../clock";
import { stationName } from "../station-index";
import type { Found, TripAnswer } from "./answer";
import type { Failure } from "./find-journeys";
import type { Leave } from "./leave";
import type { Plan } from "./plan";
import type { Words } from "./words";
import { arriving, breaksWords, duration, planWords, trainTime } from "./words";

interface Said {
	headline: string;
	words: Words[];
}

const plain = (text: string): Words => ({ text });

const FAILED: Record<Failure, string> = {
	network: "Check your network, then try again.",
	timetable: "The timetable isn't answering. Try again in a moment.",
};

/** Once the train has gone. The app can't tell whether the rider is on it. */
const sayLeft = (
	{ journey }: Plan,
	{ run, trip }: Found,
	now: number
): Said => ({
	headline: `The ${trainTime(journey)} has left`,
	words:
		minuteOf(now) < minuteOf(journey.arrives)
			? [...arriving(journey, trip.when.goal, run), plain(".")]
			: [plain(`It was due there at ${clockTime(journey.arrives)}.`)],
});

const sayLeave = (
	plan: Plan,
	{ run, trip }: Found,
	{ at, stage, travel }: Leave
): Said => {
	const guess = travel.isGuess
		? `Allows ${duration(travel.minutes)} to get to ${stationName(trip.from)}.`
		: "";
	return {
		headline: stage === "now" ? "Leave now" : `Leave by ${clockTime(at)}`,
		words: [
			...planWords(plan, trip.when, run),
			...[breaksWords(plan), guess]
				.filter(Boolean)
				.map((text) => plain(` ${text}`)),
		],
	};
};

const sayFound = (
	found: Found,
	{ now, train }: Pick<TripAnswer, "now" | "train">
): Said => {
	if (train) {
		return train.leave.stage === "left"
			? sayLeft(train.plan, found, now)
			: sayLeave(train.plan, found, train.leave);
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
	train,
}: Pick<TripAnswer, "failure" | "now" | "run" | "shown" | "train">): Said => {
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
	const said = sayFound(shown, { now, train });
	return failure
		? {
				...said,
				words: [
					...said.words,
					plain(` Last checked at ${clockTime(shown.at)}.`),
				],
			}
		: said;
};
