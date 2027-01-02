import type { Journey } from "@pinfire/trips/journey";
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { Trip } from "@pinfire/trips/trip";
import { act } from "react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";

import {
	comeBack,
	glanceAway,
	leave,
	runHook,
	settled,
} from "@/lib/hook-fixtures";
import {
	at,
	HORNSBY,
	journey,
	MARTIN_PLACE,
	ride,
	timetable,
} from "@/lib/trip/fixtures";
import type { Find } from "@/lib/trip/search";
import { SearchError } from "@/lib/trip/search";
import { usePlan } from "./use-plan";

const { findJourneys } = vi.hoisted(() => ({ findJourneys: vi.fn<Find>() }));
vi.mock("@/lib/trip/find-journeys", () => ({ findJourneys }));
vi.mock("react-native", async () => {
	const { AppState } = await import("@/lib/hook-fixtures");
	return { AppState };
});
vi.mock("expo-secure-store", () => ({
	AFTER_FIRST_UNLOCK: 0,
	getItem: () => null,
}));

const TRAINS = timetable([
	journey(ride("08:00", "08:40")),
	journey(ride("08:15", "08:55")),
	journey(ride("08:30", "09:10")),
]);
const TRIP: Trip = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 540 } },
};
const run = at("09:00");

/** The plan for a trip, where a new `minute` has the app check it again. */
const start = (trip = TRIP) =>
	runHook(
		({ minute, planned }: { minute: number; planned: Trip }) =>
			usePlan(planned, run, minute, minute),
		{ minute: at("07:30"), planned: trip }
	);

/** A search that only ends once the test says so. */
const hanging = () => {
	const { promise, reject } = Promise.withResolvers<never>();
	findJourneys.mockReturnValueOnce(promise);
	return () => settled(() => reject(new SearchError("network")));
};
const wait = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
const offline: Find = () => Promise.reject(new SearchError("network"));

beforeEach(() => {
	vi.useFakeTimers({ now: at("07:30") });
	findJourneys.mockReset().mockImplementation(TRAINS);
	return () => vi.useRealTimers();
});

it("finds a plan, and says so while it looks", async () => {
	const cutOff = hanging();
	const plan = await start();
	expect(plan.latest()).toMatchObject({ isSearching: true });
	await cutOff();
	expect(plan.latest()).toMatchObject({ failure: "network" });
	await settled(plan.latest().retry);
	expect(plan.latest()).toMatchObject({
		current: { plan: { pick: "safe" } },
		failure: undefined,
		isSearching: false,
	});
});

it("asks again when locking the phone cut it off", async () => {
	const cutOff = hanging();
	const plan = await start();
	await wait(1000);
	await leave();
	await wait(40 * MINUTE_MS);
	await comeBack();
	await wait(1000);
	await cutOff();
	expect(plan.latest().current?.plan.pick).toBe("safe");
	// It was never the network, so the rider never reads that it was.
	expect(plan.all.every(({ failure }) => !failure)).toBe(true);
});

it("asks again for one it started while the rider was away", async () => {
	const plan = await start();
	await leave();
	await wait(1000);
	// The app keeps going for a moment after the phone locks.
	const cutOff = hanging();
	await plan.render({ minute: at("07:31"), planned: TRIP });
	await wait(2 * MINUTE_MS);
	await comeBack();
	await wait(1000);
	await cutOff();
	expect(plan.latest().isSearching).toBe(false);
	expect(plan.all.every(({ failure }) => !failure)).toBe(true);
});

it("asks again when it failed while the rider was away", async () => {
	const cutOff = hanging();
	const plan = await start();
	await leave();
	await wait(1000);
	findJourneys.mockImplementation(offline);
	await cutOff();
	const searches = findJourneys.mock.calls.length;
	await wait(40 * MINUTE_MS);
	// There's nobody to see it, and it could only fail again.
	expect(findJourneys).toHaveBeenCalledTimes(searches);
	findJourneys.mockImplementation(TRAINS);
	await comeBack();
	expect(plan.latest()).toMatchObject({
		current: { plan: { pick: "safe" } },
		failure: undefined,
	});
});

it("asks once each time they're back, and then says what's wrong", async () => {
	findJourneys.mockImplementation(offline);
	const plan = await start();
	expect(findJourneys).toHaveBeenCalledTimes(1);
	await wait(1000);
	await leave();
	await wait(MINUTE_MS);
	await comeBack();
	expect(findJourneys).toHaveBeenCalledTimes(2);
	expect(plan.latest()).toMatchObject({
		failure: "network",
		isSearching: false,
	});
	await wait(5 * MINUTE_MS);
	expect(findJourneys).toHaveBeenCalledTimes(2);
});

it("asks again when they're back to one that's missing some trains", async () => {
	const train = { departs: 480, rides: [] };
	findJourneys.mockImplementation((search) =>
		search.kind === "depart-around" ? offline(search) : TRAINS(search)
	);
	const plan = await start({ ...TRIP, train });
	expect(plan.latest()).toMatchObject({ current: {}, gap: "network" });
	findJourneys.mockImplementation(TRAINS);
	await wait(1000);
	await leave();
	await comeBack();
	expect(plan.latest().current?.plan.pick).toBe("own");
	expect(plan.latest().gap).toBeUndefined();
});

it("only asks again for a good answer once it's old", async () => {
	const plan = await start();
	const first = plan.latest().current;
	const searches = findJourneys.mock.calls.length;
	await glanceAway();
	await wait(9 * MINUTE_MS);
	await leave();
	await comeBack();
	expect(findJourneys).toHaveBeenCalledTimes(searches);
	await leave();
	await wait(MINUTE_MS);
	// Coming back with no network doesn't take the good one away.
	findJourneys.mockImplementation(offline);
	await comeBack();
	expect(findJourneys).toHaveBeenCalledTimes(searches + 1);
	expect(plan.latest()).toMatchObject({ current: first, failure: "network" });
});

it("stops looking for a trip that has been replaced", async () => {
	const { promise, resolve } =
		Promise.withResolvers<Awaited<ReturnType<Find>>>();
	findJourneys.mockReturnValueOnce(promise);
	const plan = await start();
	const wrongWay = { ...TRIP, from: MARTIN_PLACE, to: HORNSBY };
	findJourneys.mockResolvedValue([]);
	await plan.render({ minute: at("07:30"), planned: wrongWay });
	const searches = findJourneys.mock.calls.length;
	const answer = await TRAINS({ at: run, ...TRIP, kind: "arrive-by" });
	await settled(() => resolve(answer));
	expect(findJourneys).toHaveBeenCalledTimes(searches);
	expect(plan.latest().shown?.trip).toBe(wrongWay);
});

it("leaves nothing running once it's gone", async () => {
	const plan = await start();
	const ran = plan.all.length;
	await plan.stop();
	const searches = findJourneys.mock.calls.length;
	await wait(20 * MINUTE_MS);
	await leave();
	await comeBack();
	expect(plan.all).toHaveLength(ran);
	expect(findJourneys).toHaveBeenCalledTimes(searches);
});

it("shows a mistake in the app to whoever's working on it", async () => {
	const report = vi.spyOn(console, "error").mockReturnValue();
	onTestFinished(() => report.mockRestore());
	const mistake = new TypeError("Not a function");
	findJourneys.mockRejectedValue(mistake);
	const plan = await start();
	expect(report).toHaveBeenCalledExactlyOnceWith(mistake);
	expect(plan.latest()).toMatchObject({
		failure: "timetable",
		isSearching: false,
	});
});

it("stops searching for a plan that's been replaced", async () => {
	const report = vi.spyOn(console, "error").mockReturnValue();
	onTestFinished(() => report.mockRestore());
	const { promise, resolve } = Promise.withResolvers<Journey[]>();
	findJourneys.mockReturnValueOnce(promise);
	const plan = await start();
	await plan.render({ minute: at("07:31"), planned: { ...TRIP } });
	const searches = findJourneys.mock.calls.length;
	await settled(() => resolve([]));
	expect(findJourneys).toHaveBeenCalledTimes(searches);
	expect(plan.latest().current?.plan.pick).toBe("safe");
	expect(report).not.toHaveBeenCalled();
});
