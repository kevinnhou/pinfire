import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { beforeEach, expect, it, vi } from "vitest";

import { comeBack, leave, runHook, settled } from "@/lib/hook-fixtures";
import { at, CHATSWOOD, HORNSBY } from "@/lib/trip/fixtures";
import type { TravelMode } from "@/modules/travel-time";
import { useTravelTime } from "./use-travel-time";

const { estimateTravelTime } = vi.hoisted(() => ({
	estimateTravelTime: vi.fn<() => Promise<number>>(),
}));
vi.mock("@/modules/travel-time", () => ({ estimateTravelTime }));
vi.mock("react-native", async () => {
	const { AppState } = await import("@/lib/hook-fixtures");
	return { AppState };
});

const HOME = { lat: -33.7, lon: 151.1 };
const TO_THE_TRAIN = {
	arriveAt: at("08:00"),
	from: HOME,
	mode: "walk" as TravelMode,
	to: HORNSBY,
};
type Request = typeof TO_THE_TRAIN;

const start = () =>
	runHook<{ asked?: Request }, number | undefined>(
		({ asked }) => useTravelTime(asked),
		{ asked: TO_THE_TRAIN }
	);
const closer = (by = 0.001) => ({ lat: HOME.lat + by, lon: HOME.lon });

beforeEach(() => {
	vi.useFakeTimers({ now: at("07:30") });
	estimateTravelTime.mockReset().mockResolvedValue(11.2 * MINUTE_MS);
	return () => vi.useRealTimers();
});

it("is a whole number of minutes, rounded up", async () => {
	expect((await start()).latest()).toBe(12);
});

it("keeps the last one for the same train when a new one fails", async () => {
	const time = await start();
	estimateTravelTime.mockRejectedValue(new Error("No network"));
	await time.render({ asked: { ...TO_THE_TRAIN, from: closer() } });
	expect(time.latest()).toBe(12);
	// How long it took then says little about another train.
	const later = { ...TO_THE_TRAIN, arriveAt: at("18:00") };
	await time.render({ asked: later });
	expect(time.latest()).toBeUndefined();
});

it("is never for another station or way of getting there", async () => {
	const time = await start();
	estimateTravelTime.mockReturnValue(new Promise(() => undefined));
	await time.render({ asked: { ...TO_THE_TRAIN, mode: "drive" } });
	expect(time.latest()).toBeUndefined();
	await time.render({ asked: { ...TO_THE_TRAIN, to: CHATSWOOD } });
	expect(time.latest()).toBeUndefined();
	await time.render({});
	expect(time.latest()).toBeUndefined();
});

it("goes by where they are now, whichever answer comes first", async () => {
	const { promise, resolve } = Promise.withResolvers<number>();
	estimateTravelTime.mockReturnValueOnce(promise);
	const time = await start();
	estimateTravelTime.mockResolvedValue(5 * MINUTE_MS);
	await time.render({ asked: { ...TO_THE_TRAIN, from: closer() } });
	await settled(() => resolve(20 * MINUTE_MS));
	expect(time.latest()).toBe(5);
});

it("is asked for again when they come back", async () => {
	// Locking the phone cut it off, and they haven't moved since.
	estimateTravelTime.mockRejectedValueOnce(new Error("Cut off"));
	const time = await start();
	expect(time.latest()).toBeUndefined();
	await leave();
	await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
	await comeBack();
	expect(time.latest()).toBe(12);
});
