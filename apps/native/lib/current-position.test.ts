import * as Location from "expo-location";
import { beforeEach, expect, it, vi } from "vitest";

import type { CurrentPosition } from "./current-position";
import { afterFailure, readPosition, settle } from "./current-position";

vi.mock("expo-location", () => ({
	Accuracy: { Balanced: 3 },
	PermissionStatus: {
		DENIED: "denied",
		GRANTED: "granted",
		UNDETERMINED: "undetermined",
	},
	getCurrentPositionAsync: vi.fn(),
	getForegroundPermissionsAsync: vi.fn(),
	getLastKnownPositionAsync: vi.fn(),
	requestForegroundPermissionsAsync: vi.fn(),
}));

const check = vi.mocked(Location.getForegroundPermissionsAsync);
const prompt = vi.mocked(Location.requestForegroundPermissionsAsync);
const lastKnown = vi.mocked(Location.getLastKnownPositionAsync);
const locate = vi.mocked(Location.getCurrentPositionAsync);

const permission = (
	status: Location.PermissionStatus
): Location.LocationPermissionResponse => ({
	canAskAgain: status !== Location.PermissionStatus.DENIED,
	expires: "never",
	granted: status === Location.PermissionStatus.GRANTED,
	status,
});
const granted = permission(Location.PermissionStatus.GRANTED);
const denied = permission(Location.PermissionStatus.DENIED);
const undetermined = permission(Location.PermissionStatus.UNDETERMINED);

const fix = (lat: number, age = 0): Location.LocationObject => ({
	coords: {
		accuracy: 30,
		altitude: null,
		altitudeAccuracy: null,
		heading: null,
		latitude: lat,
		longitude: 151.2,
		speed: null,
	},
	timestamp: Date.now() - age,
});

/** Starts a reading and collects what it shows. */
const read = (canAsk: boolean) => {
	const controller = new AbortController();
	const shown: CurrentPosition[] = [];
	const done = readPosition({
		canAsk,
		show: (position) => shown.push(position),
		signal: controller.signal,
	});
	return { controller, done, shown };
};

beforeEach(() => {
	vi.resetAllMocks();
	check.mockResolvedValue(granted);
	lastKnown.mockResolvedValue(null);
	locate.mockResolvedValue(fix(-33.88));
});

it("asks in Search, then finds the rider", async () => {
	check.mockResolvedValue(undetermined);
	prompt.mockResolvedValue(granted);
	const { done, shown } = read(true);
	await done;
	expect(shown).toEqual([
		{ status: "unknown" },
		expect.objectContaining({ position: { lat: -33.88, lon: 151.2 } }),
	]);
});

it("forgets the rider without asking when Allow Once runs out on another tab", async () => {
	check.mockResolvedValue(undetermined);
	const { done, shown } = read(false);
	await done;
	expect(shown).toEqual([{ status: "unknown" }]);
	expect(prompt).not.toHaveBeenCalled();
});

it.each([granted, undetermined])(
	"stops after leaving Search with permission $status",
	async (result) => {
		const lookup = Promise.withResolvers<Location.LocationPermissionResponse>();
		check.mockReturnValue(lookup.promise);
		const { controller, done, shown } = read(true);
		controller.abort();
		lookup.resolve(result);
		await done;
		expect(prompt).not.toHaveBeenCalled();
		expect(lastKnown).not.toHaveBeenCalled();
		expect(locate).not.toHaveBeenCalled();
		expect(shown).toEqual([]);
	}
);

it("stops after the permission prompt if Search is no longer open", async () => {
	check.mockResolvedValue(undetermined);
	const prompted = Promise.withResolvers<void>();
	const choice = Promise.withResolvers<Location.LocationPermissionResponse>();
	prompt.mockImplementationOnce(() => {
		prompted.resolve();
		return choice.promise;
	});
	const { controller, done, shown } = read(true);
	await prompted.promise;
	controller.abort();
	choice.resolve(granted);
	await done;
	expect(shown).toEqual([{ status: "unknown" }]);
	expect(lastKnown).not.toHaveBeenCalled();
	expect(locate).not.toHaveBeenCalled();
});

it("says when location isn't allowed", async () => {
	check.mockResolvedValue(denied);
	const { done, shown } = read(true);
	await done;
	expect(shown).toEqual([{ status: "denied" }]);
	expect(prompt).not.toHaveBeenCalled();
});

it("shows an older position while waiting for a new one", async () => {
	lastKnown.mockResolvedValue(fix(-33.8, 120_000));
	const { done, shown } = read(true);
	await done;
	expect(shown).toMatchObject([
		{ position: { lat: -33.8 } },
		{ position: { lat: -33.88 } },
	]);
});

it("leaves the GPS off when the last position is fresh", async () => {
	lastKnown.mockResolvedValue(fix(-33.8));
	await read(true).done;
	expect(locate).not.toHaveBeenCalled();
});

it("keeps the position until the rider has really moved", () => {
	const at = (lat: number, fixedAt: number) => ({
		fixedAt,
		position: { lat, lon: 151.2 },
		status: "found" as const,
	});
	const before = at(-33.88, 1);
	const drifted = settle(before, at(-33.8801, 2));
	expect(drifted).toEqual({ ...before, fixedAt: 2 });
	expect(drifted).toHaveProperty("position", before.position);
	const moved = at(-33.89, 2);
	expect(settle(before, moved)).toBe(moved);
	expect(settle(before, { status: "denied" })).toEqual({ status: "denied" });
});

it("keeps only a recent position when a reading fails", async () => {
	locate.mockRejectedValue(new Error("No signal"));
	await expect(read(true).done).rejects.toThrow("No signal");

	const at = (age: number): CurrentPosition => ({
		fixedAt: Date.now() - age,
		position: { lat: -33.88, lon: 151.2 },
		status: "found",
	});
	const recent = at(60_000);
	expect(afterFailure(recent)).toBe(recent);
	expect(afterFailure(at(301_000))).toEqual({ status: "unknown" });
	// Allowed again in Settings, so the arrow mustn't still lead there.
	expect(afterFailure({ status: "denied" })).toEqual({ status: "unknown" });
});
