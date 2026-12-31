import * as Location from "expo-location";
import { beforeEach, expect, it, vi } from "vitest";

import type { CurrentPosition } from "./current-position";
import { createPositionReader } from "./current-position";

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
const cached = vi.mocked(Location.getLastKnownPositionAsync);
const locate = vi.mocked(Location.getCurrentPositionAsync);
const show = vi.fn<(current: CurrentPosition) => void>();
const permission = (
	status: Location.PermissionStatus
): Location.LocationPermissionResponse => ({
	canAskAgain: status !== Location.PermissionStatus.DENIED,
	expires: "never",
	granted: status === Location.PermissionStatus.GRANTED,
	status,
});
const granted = permission(Location.PermissionStatus.GRANTED);
const expired = permission(Location.PermissionStatus.UNDETERMINED);
const denied = permission(Location.PermissionStatus.DENIED);
const fix = (age = 0): Location.LocationObject => ({
	coords: {
		accuracy: 30,
		altitude: null,
		altitudeAccuracy: null,
		heading: null,
		latitude: -33.88,
		longitude: 151.2,
		speed: null,
	},
	timestamp: Date.now() - age,
});

beforeEach(() => {
	vi.resetAllMocks();
	check.mockResolvedValue(granted);
	prompt.mockResolvedValue(granted);
	cached.mockResolvedValue(null);
	locate.mockImplementation(() => Promise.resolve(fix()));
});

it("doesn't prompt from a stale Search visit, even after returning to Search", async () => {
	const reader = createPositionReader(show);
	const lookup = Promise.withResolvers<Location.LocationPermissionResponse>();
	check.mockReturnValueOnce(lookup.promise).mockResolvedValueOnce(expired);
	const previous = reader.focus("search");
	reader.blur();
	await reader.focus("search");
	lookup.resolve(expired);
	await previous;
	expect(prompt).toHaveBeenCalledTimes(1);
	expect(locate).toHaveBeenCalledTimes(1);
	expect(show).toHaveBeenLastCalledWith({
		position: { lat: -33.88, lon: 151.2 },
		status: "found",
	});
});

it("doesn't start a cache lookup after the permission prompt outlives Search", async () => {
	const reader = createPositionReader(show);
	check.mockResolvedValue(expired);
	const answer = Promise.withResolvers<Location.LocationPermissionResponse>();
	prompt.mockReturnValue(answer.promise);
	const pending = reader.focus("search");
	await vi.waitFor(() => expect(prompt).toHaveBeenCalledOnce());
	reader.blur();
	answer.resolve(granted);
	await pending;
	expect(cached).not.toHaveBeenCalled();
	expect(locate).not.toHaveBeenCalled();
});

it("doesn't start GPS if the cached result arrives after blur", async () => {
	const reader = createPositionReader(show);
	const lookup = Promise.withResolvers<Location.LocationObject | null>();
	cached.mockReturnValue(lookup.promise);
	const pending = reader.focus("map");
	await vi.waitFor(() => expect(cached).toHaveBeenCalledOnce());
	reader.blur();
	lookup.resolve(fix(120_000));
	await pending;
	expect(locate).not.toHaveBeenCalled();
	expect(show).not.toHaveBeenCalled();
});

it.each([
	[expired, "locating"],
	[denied, "denied"],
] as const)(
	"forgets the rider when permission becomes $0.status outside Search",
	async (result, status) => {
		const reader = createPositionReader(show);
		await reader.focus("search");
		expect(show).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: "found" })
		);
		reader.blur();
		check.mockResolvedValueOnce(result);
		await reader.focus("map");
		expect(show).toHaveBeenLastCalledWith({ status });
		expect(prompt).not.toHaveBeenCalled();
		expect(cached).toHaveBeenCalledTimes(1);

		// A failure after re-grant must not revive the recently cleared fix.
		locate.mockRejectedValueOnce(new Error("No signal"));
		await reader.refresh();
		expect(show).toHaveBeenLastCalledWith({ status: "unavailable" });
	}
);

it("ignores a late GPS fix after a newer permission check denied access", async () => {
	const reader = createPositionReader(show);
	const gps = Promise.withResolvers<Location.LocationObject>();
	locate.mockReturnValueOnce(gps.promise);
	const pending = reader.focus("search");
	await vi.waitFor(() => expect(locate).toHaveBeenCalledOnce());
	reader.blur();
	check.mockResolvedValueOnce(denied);
	await reader.focus("map");
	gps.resolve(fix());
	await pending;
	expect(show).toHaveBeenCalledExactlyOnceWith({ status: "denied" });
});

it("retries a failed fix and coalesces repeated presses and foreground events", async () => {
	const reader = createPositionReader(show);
	locate.mockRejectedValueOnce(new Error("No signal"));
	await reader.focus("search");
	expect(show).toHaveBeenLastCalledWith({ status: "unavailable" });
	await Promise.all([
		reader.refresh(),
		reader.refresh(),
		reader.focus("search"),
	]);
	expect(locate).toHaveBeenCalledTimes(2);
	expect(show).toHaveBeenLastCalledWith(
		expect.objectContaining({ status: "found" })
	);
	reader.blur();
	await reader.refresh();
	expect(check).toHaveBeenCalledTimes(2);
});

it("reuses a fresh fix and drops it after five minutes if a refresh fails", async () => {
	vi.useFakeTimers();
	try {
		const reader = createPositionReader(show);
		cached.mockResolvedValueOnce(fix());
		await reader.focus("map");
		expect(cached).toHaveBeenCalledWith({ maxAge: 300_000 });
		expect(locate).not.toHaveBeenCalled();
		locate.mockRejectedValue(new Error("No signal"));
		vi.advanceTimersByTime(300_000);
		await reader.refresh();
		expect(show).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ status: "found" })
		);
		vi.advanceTimersByTime(1);
		await reader.refresh();
		expect(show).toHaveBeenLastCalledWith({ status: "unavailable" });
	} finally {
		vi.useRealTimers();
	}
});

it("cancels a delayed request as soon as the map takes over from Search", async () => {
	const reader = createPositionReader(show);
	const lookup = Promise.withResolvers<Location.LocationPermissionResponse>();
	check.mockReturnValueOnce(lookup.promise).mockResolvedValueOnce(expired);
	const search = reader.focus("search");
	await reader.focus("map");
	lookup.resolve(expired);
	await search;
	expect(prompt).not.toHaveBeenCalled();
	expect(cached).not.toHaveBeenCalled();
	expect(locate).not.toHaveBeenCalled();
});

it("clears an expired fix before asking again and recovers after Settings", async () => {
	const reader = createPositionReader(show);
	await reader.focus("map");
	check.mockResolvedValueOnce(expired);
	const answer = Promise.withResolvers<Location.LocationPermissionResponse>();
	prompt.mockReturnValueOnce(answer.promise);
	const search = reader.focus("search");
	await vi.waitFor(() => expect(prompt).toHaveBeenCalledOnce());
	expect(show).toHaveBeenLastCalledWith({ status: "locating" });
	answer.resolve(denied);
	await search;
	expect(show).toHaveBeenLastCalledWith({ status: "denied" });
	reader.blur();
	await reader.focus("search");
	expect(show).toHaveBeenLastCalledWith(
		expect.objectContaining({ status: "found" })
	);
	expect(prompt).toHaveBeenCalledOnce();
});
