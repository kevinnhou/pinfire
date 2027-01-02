import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import { runHook, settled } from "@/lib/hook-fixtures";
import {
	at,
	HORNSBY,
	journey,
	MARTIN_PLACE,
	ride,
	timetable,
} from "@/lib/trip/fixtures";
import type { Find } from "@/lib/trip/search";
import type { SavedTrip } from "@/lib/trips";
import { endDraft, pickStation } from "@/stores/draft-store";
import { useTrips } from "@/stores/trips-store";
import { useActiveTrip } from "./use-active-trip";

const DAY_MS = 24 * 60 * MINUTE_MS;
const { findJourneys, setItem } = vi.hoisted(() => ({
	findJourneys: vi.fn<Find>(),
	setItem: vi.fn(),
}));
vi.mock("expo-secure-store", () => ({
	AFTER_FIRST_UNLOCK: 0,
	getItem: () => null,
	setItem,
}));
vi.mock("react-native", async () => {
	const { AppState } = await import("@/lib/hook-fixtures");
	return { Alert: { alert: vi.fn() }, AppState };
});
vi.mock("@/modules/travel-time", () => ({ estimateTravelTime: vi.fn() }));
vi.mock("@/lib/trip/find-journeys", () => ({ findJourneys }));

const HOME: SavedTrip = {
	from: HORNSBY,
	id: "home",
	since: 0,
	to: MARTIN_PLACE,
	when: {
		days: [1, 2, 3, 4, 5],
		goal: { kind: "depart-around", time: 17 * 60 + 30 },
	},
};
const MONDAY = [
	journey(ride("17:32", "17:50")),
	journey(ride("17:47", "18:05")),
	journey(ride("18:02", "18:20")),
];
const TUESDAY = MONDAY.map(({ arrives, departs, legs }) => ({
	arrives: arrives + DAY_MS,
	departs: departs + DAY_MS,
	legs: legs.map((leg) => ({
		...leg,
		arrives: leg.arrives + DAY_MS,
		departs: leg.departs + DAY_MS,
	})),
}));
const TRAINS = timetable([...MONDAY, ...TUESDAY]);

beforeEach(() => {
	vi.useFakeTimers({ now: at("17:20") });
	findJourneys.mockImplementation(TRAINS);
	setItem.mockReset();
	useTrips.setState({ arrivals: {}, trips: [HOME] });
	endDraft();
	return () => vi.useRealTimers();
});

it("moves on to the next day once, when the train gets there", async () => {
	const pulse = await runHook(useActiveTrip, undefined);
	/** What Pulse shows over some time, without what stays the same. */
	const shownUntil = async (time: string) => {
		pulse.all.length = 0;
		await act(async () => {
			await vi.advanceTimersByTimeAsync(at(time) - Date.now());
		});
		const runs = pulse.all.map(({ shown }) => shown?.run);
		return runs.filter((run, index) => run !== runs[index - 1]);
	};
	const monday = at("17:30");
	expect(await shownUntil("17:40")).toEqual([monday]);
	expect(pulse.latest().answer?.toCatch?.leave.stage).toBe("left");
	expect(await shownUntil("17:49")).toEqual([monday]);
	expect(await shownUntil("18:30")).toEqual([monday + DAY_MS]);
	expect(pulse.latest().answer?.toCatch).toMatchObject({
		leave: { stage: "before" },
		plan: { journey: { departs: at("17:32") + DAY_MS } },
	});
	// One for each day it found a train for.
	expect(setItem).toHaveBeenCalledTimes(2);
});

it("doesn't mistake a trip being added for the one on Pulse", async () => {
	const pulse = await runHook(useActiveTrip, undefined);
	expect(setItem).toHaveBeenCalledTimes(1);
	await settled(() => {
		pickStation(MARTIN_PLACE);
		pickStation(HORNSBY);
	});
	expect(pulse.latest()).toMatchObject({
		answer: { toCatch: { plan: { pick: "safe" } }, trip: { to: MARTIN_PLACE } },
		shown: { trip: { id: "home" } },
	});
	expect(setItem).toHaveBeenCalledTimes(1);
});
