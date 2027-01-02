import { beforeEach, expect, it, vi } from "vitest";

import { comeBack, leave, runHook, settled } from "@/lib/hook-fixtures";
import { at } from "@/lib/trip/fixtures";
import { useMinute } from "./use-minute";

vi.mock("react-native", async () => {
	const { AppState } = await import("@/lib/hook-fixtures");
	return { AppState };
});

beforeEach(() => {
	vi.useFakeTimers({ now: at("07:30:45") });
	return () => vi.useRealTimers();
});

it("only draws again when the minute changes", async () => {
	const minute = await runHook(useMinute, undefined);
	await settled(() => vi.advanceTimersByTime(10_000));
	expect(minute.all).toEqual([at("07:30")]);
	await settled(() => vi.advanceTimersByTime(10_000));
	expect(minute.all).toEqual([at("07:30"), at("07:31")]);
});

it("is right as soon as the rider is back", async () => {
	const minute = await runHook(useMinute, undefined);
	await leave();
	// Timers stop while the phone is locked, but not the clock.
	vi.setSystemTime(at("08:10:05"));
	await comeBack();
	expect(minute.latest()).toBe(at("08:10"));
});
