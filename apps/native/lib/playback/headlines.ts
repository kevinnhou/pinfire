/** What a playback says as it goes. */

import { TIGHT_CHANGE_MINUTES } from "@pinfire/trips/limits";
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { clockTime, minutesBetween } from "../clock";
import { lastOf } from "../last-of";
import type { Morning, Ride } from "./morning";
import { stationName } from "./stations";
import type { Phase, Timeline } from "./timeline";
import { SET_OFF_SECONDS } from "./timeline";

export interface Headline {
	body: string;
	/** In seconds of playback. */
	from: number;
	title: string;
}

/** Long enough to read that they've missed it. */
const MISSED_SECONDS = 2.2;

const minutes = (count: number) => `${count}\u00A0min`;
const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}.`;

/** With a time they set themselves, there's no knowing how they travel. */
const TRAVEL: Record<Morning["travel"], { going: string; toGo: string }> = {
	drive: { going: "Driving to", toGo: "to drive" },
	set: { going: "Heading to", toGo: "to get there" },
	walk: { going: "Walking to", toGo: "to walk" },
};

const settingOff = (morning: Morning): Omit<Headline, "from">[] => {
	const { leaves, legs, minutesLate, missed, reaches, travel } = morning;
	const { going, toGo } = TRAVEL[travel];
	const [{ departs, from }] = missed ? [missed] : legs;
	const isLate = minutesLate > 0;
	return [
		{
			body: isLate
				? `${minutes(minutesLate)} later than you should`
				: `${minutes(minutesBetween(leaves, reaches))} ${toGo}, ${minutes(minutesBetween(reaches, departs))} to spare`,
			title: `Leave at ${clockTime(leaves)}`,
		},
		{
			body: isLate
				? `You left ${minutes(minutesLate)} late`
				: `There at ${clockTime(reaches)}`,
			title: `${going} ${stationName(from)}`,
		},
	];
};

const missing = (ride: Ride, reaches: number) => {
	const behind = minutesBetween(ride.departs, reaches);
	return {
		body:
			behind > 0 ? `You're ${minutes(behind)} behind it` : "You just miss it",
		title: `The ${clockTime(ride.departs)} leaves without you`,
	};
};

const waiting = ({ legs, reaches }: Morning, leg: number, ride: Ride) => {
	const before = legs[leg - 1];
	const wait = minutesBetween(before?.arrives ?? reaches, ride.departs);
	if (before && before.mode !== "walk") {
		return {
			body: `${ride.platform}, ${wait > 0 ? `next one in ${minutes(wait)}` : "leaving now"}`,
			title: `Changing at ${stationName(ride.from)}`,
		};
	}
	return {
		body: `${ride.platform}, ${wait > 0 ? `${minutes(wait)} to wait` : "just in time"}`,
		title: `Waiting for the ${clockTime(ride.departs)}`,
	};
};

/** How they do against the time they asked for, if they asked for one. */
const standing = (arrives: number, arriveBy?: number) => {
	if (arriveBy === undefined) {
		return;
	}
	const early = minutesBetween(arrives, arriveBy);
	if (early === 0) {
		return arrives > arriveBy ? "less than a minute late" : "right on time";
	}
	return early > 0 ? `${minutes(early)} early` : `${minutes(-early)} late`;
};

const tightChange = ({ legs }: Morning) => {
	for (const [i, leg] of legs.slice(1).entries()) {
		const before = legs[i];
		// Walking is part of a change, unless the trip starts with it.
		const isChange = leg.mode !== "walk" && (before.mode !== "walk" || i > 0);
		const spare = leg.departs - before.arrives;
		if (isChange && spare < TIGHT_CHANGE_MINUTES * MINUTE_MS) {
			return `Only ${minutes(minutesBetween(before.arrives, leg.departs))} to change at ${stationName(leg.from)}.`;
		}
	}
};

const arriving = (morning: Morning) => {
	const { arriveBy, legs, minutesLate, missed } = morning;
	const arrives = clockTime(lastOf(legs).arrives);
	const result = standing(lastOf(legs).arrives, arriveBy);
	const train = legs.find((leg) => leg.mode !== "walk") ?? legs[0];
	const time = clockTime(train.departs);
	const standingBy = result ? `, ${result}` : "";

	let how = [`On the ${time}${standingBy}.`];
	if (missed) {
		how = [`The ${time} gets you in at ${arrives}${standingBy}.`];
	} else if (minutesLate > 0) {
		how = [
			`You leave ${minutes(minutesLate)} late and still make the ${time}.`,
			result ? sentence(result) : "",
		];
	}
	return {
		body: [...how, tightChange(morning)].filter(Boolean).join(" "),
		title: missed
			? `You miss the ${clockTime(missed.departs)}`
			: `In at ${arrives}`,
	};
};

const during = (phase: Phase, morning: Morning): Omit<Headline, "from">[] => {
	if (phase.kind === "to-station") {
		return settingOff(morning);
	}
	if (phase.kind === "arrived") {
		return [arriving(morning)];
	}
	const { legs } = morning;
	const leg = legs[phase.leg];
	if (leg.mode === "walk") {
		const isLast = phase.leg === legs.length - 1;
		return [
			{
				body: isLast
					? `In at ${clockTime(leg.arrives)}`
					: `To ${stationName(leg.to)}`,
				title: "A short walk",
			},
		];
	}
	if (phase.kind === "wait") {
		return [waiting(morning, phase.leg, leg)];
	}
	return [
		{
			body: `${minutes(minutesBetween(leg.departs, leg.arrives))}, in at ${clockTime(leg.arrives)}`,
			title: `On the ${clockTime(leg.departs)}`,
		},
	];
};

export const headlinesOf = (
	morning: Morning,
	{ phases, trains }: Timeline
): Headline[] => {
	const all = phases.flatMap((phase) =>
		during(phase, morning).map((words, i) => ({
			...words,
			from: phase.from + i * SET_OFF_SECONDS,
		}))
	);
	const missed = trains.find(({ isMissed }) => isMissed);
	if (!missed) {
		return all;
	}
	// Cuts in as it pulls out, then what was being said carries on.
	const { leaves, ride } = missed;
	const back = leaves + MISSED_SECONDS;
	const resumes = all.findLast(({ from }) => from <= back);
	return [
		...all.filter(({ from }) => from <= leaves),
		{ ...missing(ride, morning.reaches), from: leaves },
		...(resumes ? [{ ...resumes, from: back }] : []),
		...all.filter(({ from }) => from > back),
	];
};
