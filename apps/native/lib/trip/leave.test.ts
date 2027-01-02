import { expect, it } from "vitest";

import { at, journey, ride } from "./fixtures";
import { leaveFor, travelModeFor } from "./leave";

const WALK = { travel: "walk", travelTime: 10 } as const;
const SET = { travel: "set", travelTime: 10 } as const;
const EIGHT = { journey: journey(ride("08:00", "08:40")), spare: 2 };

it("allows for getting there and some time to spare", () => {
	const leave = leaveFor(EIGHT, SET, at("07:00"));
	expect(leave).toEqual({
		at: at("07:48"),
		stage: "before",
		travel: { isGuess: false, minutes: 10 },
	});
});

it("goes from before to now to left", () => {
	const stage = (time: string, train = EIGHT) =>
		leaveFor(train, SET, at(time)).stage;
	expect(stage("07:47")).toBe("before");
	expect(stage("07:48")).toBe("now");
	// It hasn't left until its minute is over.
	expect(stage("08:00")).toBe("now");
	expect(stage("08:01")).toBe("left");
	expect(stage("08:50")).toBe("left");
});

it("goes by the minutes on a clock, whatever the seconds", () => {
	const late = { journey: journey(ride("08:12:36", "08:51")), spare: 2 };
	const leave = leaveFor(late, SET, at("08:00"));
	expect(leave.at).toBe(at("08:00"));
	expect(leave.stage).toBe("now");
	expect(leaveFor(late, SET, at("08:12")).stage).toBe("now");
	expect(leaveFor(late, SET, at("08:13")).stage).toBe("left");
});

it("waits for the train itself when the way starts with a walk", () => {
	const walk = {
		arrives: at("08:06"),
		departs: at("08:00"),
		from: "200060",
		mode: "walk" as const,
		path: [],
		to: "200070",
	};
	const train = ride("08:09", "08:40");
	const legs = [walk, train];
	const way = { arrives: train.arrives, departs: walk.departs, legs };
	const leave = leaveFor({ journey: way, spare: 2 }, SET, at("08:05"));
	expect(leave).toMatchObject({ at: at("07:48"), stage: "now" });
});

it("uses where the rider is only within an hour of leaving", () => {
	const mode = (time: string) => travelModeFor(EIGHT, WALK, at(time));
	// It's 7:48 by the time they've set.
	expect(mode("06:47")).toBeUndefined();
	expect(mode("06:48")).toBe("walk");
	expect(mode("08:00")).toBe("walk");
	expect(mode("08:01")).toBeUndefined();
	expect(travelModeFor(EIGHT, SET, at("07:30"))).toBeUndefined();
});

it("uses the time they've set when where they are doesn't help", () => {
	const travel = (estimate?: number) =>
		leaveFor(EIGHT, WALK, at("07:00"), estimate).travel;
	expect(travel()).toEqual({ isGuess: true, minutes: 10 });
	expect(travel(25)).toEqual({ isGuess: false, minutes: 25 });
	// A station an hour away isn't the one they leave from.
	expect(travel(61)).toEqual({ isGuess: true, minutes: 10 });
});
