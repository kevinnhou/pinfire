/** What the app says about a trip. */

import type { Journey, Ride } from "@pinfire/trips/journey";
import { firstRide, ridesOf } from "@pinfire/trips/journey";
import { tightChanges } from "@pinfire/trips/limits";
import { toSydney } from "@pinfire/trips/sydney-time";
import type { Goal, Trip, Weekday, When } from "@pinfire/trips/trip";
import {
	clockTime,
	dayOf,
	minuteOf,
	minutesBetween,
	pickedTime,
} from "../clock";
import { stationName } from "../station-index";
import { hasLeft } from "./leave";
import type { Option } from "./options";
import type { Plan } from "./plan";

/** Part of a sentence. The strong parts stand out. */
export interface Words {
	isStrong?: boolean;
	text: string;
}

const strong = (text: string): Words => ({ isStrong: true, text });
const plain = (text: string): Words => ({ text });

/** Keeps a phrase on one line. */
const unbroken = (text: string) => text.replaceAll(" ", "\u00A0");

const HOUR = 60;

/** Such as 16 min, or 1 h 5 min. */
export const duration = (minutes: number): string => {
	const hours = Math.floor(minutes / HOUR);
	const rest = minutes % HOUR;
	return unbroken(
		[
			hours > 0 ? `${hours} h` : "",
			rest > 0 || hours === 0 ? `${rest} min` : "",
		]
			.filter(Boolean)
			.join(" ")
	);
};

/** In the order a week is shown. */
export const WEEK: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAMES = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

export const GOAL_NAMES: Record<Goal["kind"], string> = {
	"arrive-by": "Be there by",
	"depart-around": "Leave around",
};

const DAY_SETS: Record<string, string> = {
	"0123456": "Every day",
	"12345": "Weekdays",
	"60": "Weekends",
};
const MOST_DAYS_NAMED = 3;

export const daysWords = (days: readonly Weekday[]): string => {
	const inOrder = WEEK.filter((day) => days.includes(day));
	const set = DAY_SETS[inOrder.join("")] ?? DAY_SETS[[...days].sort().join("")];
	if (set) {
		return set;
	}
	if (inOrder.length === 1) {
		return `${DAY_NAMES[inOrder[0]]}s`;
	}
	return inOrder.length > MOST_DAYS_NAMED
		? `${inOrder.length} days a week`
		: inOrder.map((day) => DAY_NAMES[day].slice(0, 3)).join(", ");
};

export const stationsWords = ({ from, to }: Pick<Trip, "from" | "to">) =>
	`${stationName(from)} to ${stationName(to)}`;

const WEEK_DAYS = 7;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** Such as "Tomorrow", "Saturday" or "Sat 16 Jan". */
const dayWords = (at: number, now: number): string => {
	const ahead = dayOf(at) - dayOf(now);
	const date = new Date(toSydney(at));
	const name = DAY_NAMES[date.getUTCDay()];
	if (ahead >= WEEK_DAYS) {
		return `${name.slice(0, 3)} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
	}
	return ["Today", "Tomorrow"][ahead] ?? name;
};

/** Such as "Tomorrow, 9:00 am", or "Weekdays, 9:00 am" for one that repeats. */
export const whenWords = (when: When, run: number, now: number): string =>
	`${"days" in when ? daysWords(when.days) : dayWords(run, now)}, ${pickedTime(when.goal.time)}`;

/** Such as "Tomorrow, Martin Place by 9:00 am". */
export const tripWords = (
	{ to, when: { goal } }: Pick<Trip, "to" | "when">,
	run: number,
	now: number
): string => {
	const words = `${stationName(to)} ${goal.kind === "arrive-by" ? "by" : "around"} ${pickedTime(goal.time)}`;
	return dayOf(run) === dayOf(now) ? words : `${dayWords(run, now)}, ${words}`;
};

/** Such as "platform 3", for the middle of a sentence. */
export const platformName = ({ platform }: Ride): string =>
	unbroken(`${platform[0].toLowerCase()}${platform.slice(1)}`);

/** Names the station too when they walk to another one first. */
const platformWords = (ride: Ride, start: string) =>
	ride.from === start
		? platformName(ride)
		: `${platformName(ride)} at ${stationName(ride.from)}`;

/** How a train is named: by when it leaves. */
export const trainTime = ({ legs }: Pick<Journey, "legs">): string =>
	clockTime(firstRide(legs).departs);

/** Such as "Arriving at 8:40, 20 min early". */
export const arriving = (
	{ arrives }: Pick<Journey, "arrives">,
	{ kind }: Goal,
	run: number
): Words[] => {
	const time = strong(clockTime(arrives));
	if (kind !== "arrive-by") {
		return [plain("Arriving at "), time];
	}
	const early = minutesBetween(arrives, run);
	if (early === 0) {
		return [plain("Arriving right on "), time];
	}
	return [
		plain("Arriving at "),
		time,
		plain(
			`, ${duration(Math.abs(early))}\u00A0${early > 0 ? "early" : "late"}`
		),
	];
};

/** What a plan comes down to, under the time to leave. */
export const planWords = (
	{ journey, minutesLate, ownIsMissing, pick }: Plan,
	when: When,
	run: number
): Words[] => {
	const { arrives, legs } = journey;
	const ride = firstRide(legs);
	const platform = platformWords(ride, legs[0].from);
	const missing = ownIsMissing
		? [
				plain(
					`Your ${"days" in when ? "usual train" : "train"} doesn't run that day. `
				),
			]
		: [];
	if (pick === "too-late") {
		const isLate = minutesLate > 0;
		return [
			...missing,
			plain(
				`${isLate ? `Nothing gets you there by ${clockTime(run)}. ` : ""}The first is the `
			),
			strong(trainTime(journey)),
			plain(` from ${platform}, arriving ${isLate ? "at" : "right on"} `),
			strong(clockTime(arrives)),
			plain("."),
		];
	}
	return [
		...missing,
		plain("For the "),
		strong(trainTime(journey)),
		plain(` from ${platform}. `),
		...arriving(journey, when.goal, run),
		plain("."),
	];
};

/** Such as "The 8:12, suggested". */
export const pickWords = ({ journey, pick }: Plan): string =>
	`The ${trainTime(journey)}${pick === "safe" ? ", suggested" : ""}`;

/** When a listed train gets there, next to the rider's time. */
export const arrivalWords = (option: Option, goal: Goal, run: number): string =>
	arriving(option, goal, run)
		.map(({ text }) => text)
		.join("");

/** Such as "39 min, change at Central". */
export const rideWords = ({ arrives, departs, legs }: Option): string => {
	const [, ...changes] = ridesOf(legs);
	const length = duration(minutesBetween(departs, arrives));
	if (changes.length === 0) {
		return `${length}, no changes`;
	}
	return changes.length === 1
		? `${length}, change at ${stationName(changes[0].from)}`
		: `${length}, ${changes.length} changes`;
};

/** Such as "gets you there at 8:55", or "12 min late". */
const gettingThere = (arrives: number, { kind }: Goal, run: number): string => {
	const late = kind === "arrive-by" ? minutesBetween(run, arrives) : undefined;
	if (late === 0) {
		return `gets you there right on ${clockTime(run)}`;
	}
	return late && late > 0
		? `gets you there ${duration(late)}\u00A0late`
		: `gets you there at ${clockTime(arrives)}`;
};

/**
 * What missing the train costs, or what there is for a rider who has. Nothing once
 * the one after it has left too.
 */
export const missWords = (
	{ allowsExtra, backup, backupIsUnchecked, journey }: Omit<Plan, "pick">,
	goal: Goal,
	run: number,
	now: number
): string => {
	const isGone = hasLeft(journey, now);
	const train = `the ${trainTime(journey)}`;
	if (!backup) {
		if (isGone) {
			return "";
		}
		if (!backupIsUnchecked) {
			return `Nothing leaves after ${train}.`;
		}
		const unchecked = `Couldn't check what leaves after ${train}`;
		return allowsExtra
			? `${unchecked}, so this allows extra time.`
			: `${unchecked}.`;
	}
	const next = `${trainTime(backup)} ${gettingThere(backup.arrives, goal, run)}.`;
	if (!isGone) {
		return `Miss ${train} and the ${next}`;
	}
	return hasLeft(backup, now) ? "" : `Missed it? The ${next}`;
};

const BREAKS: Record<Plan["breaks"][number], string> = {
	early: "It leaves earlier before your time than you've set.",
	intercity: "It's an intercity train, which you've turned off.",
	longestWalk: "It has a longer walk than you've set.",
	shortestChange: "It has less time to change than you've set.",
};

/** The settings the rider's own train goes past. */
export const breaksWords = ({ breaks }: Plan): string =>
	breaks.map((limit) => BREAKS[limit]).join(" ");

/** What each tight change still ahead could cost, and where it is. */
export const tightChangeWords = (
	{ arrivalsIfMissed, legs }: Option,
	goal: Goal,
	run: number,
	now: number
): string =>
	tightChanges(legs)
		.filter(({ ride }) => minuteOf(ride.departs) >= minuteOf(now))
		.map(({ ride, spare }) => {
			const change = `Only ${duration(spare)} to change at ${stationName(ride.from)}`;
			const arrives = arrivalsIfMissed.get(ride);
			if (arrives === undefined) {
				return `${change}. Couldn't check what comes after it.`;
			}
			return Number.isFinite(arrives)
				? `${change}. If you miss it, the next one ${gettingThere(arrives, goal, run)}.`
				: `${change}, with nothing after it.`;
		})
		.join(" ");

/** About the change at a station, if it's tight. */
export const changeWords = (
	{ arrivalsIfMissed, legs }: Option,
	station: string
): string[] => {
	const change = tightChanges(legs).find(({ ride }) => ride.from === station);
	if (!change) {
		return [];
	}
	const arrives = arrivalsIfMissed.get(change.ride);
	let miss = "Nothing after it";
	if (arrives === undefined) {
		miss = "Missing it isn't checked";
	} else if (Number.isFinite(arrives)) {
		miss = `Miss it and arrive at ${clockTime(arrives)}`;
	}
	return [`${duration(change.spare)} to change`, miss];
};
