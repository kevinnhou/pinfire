import type { Trip } from "@pinfire/trips/trip";
import { beforeEach, expect, it, vi } from "vitest";

import { at, CHATSWOOD, HORNSBY, MARTIN_PLACE } from "../lib/trip/fixtures";

const { alert, getItem, setItem } = vi.hoisted(() => ({
	alert: vi.fn(),
	getItem: vi.fn<(key: string) => string | null>(),
	setItem: vi.fn(),
}));
vi.mock("expo-secure-store", () => ({
	AFTER_FIRST_UNLOCK: 0,
	getItem,
	setItem,
}));
vi.mock("react-native", () => ({
	Alert: { alert },
	AppState: { addEventListener: vi.fn() },
}));

const TO_WORK: Trip = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 540 } },
};
const LUNCH: Trip = {
	from: MARTIN_PLACE,
	to: CHATSWOOD,
	when: { date: "2027-01-04", goal: { kind: "arrive-by", time: 720 } },
};

const launch = (saved: object = {}) => {
	vi.resetModules();
	getItem.mockReturnValue(JSON.stringify(saved));
	return import("./trips-store");
};
const lastSaved = () => JSON.parse(setItem.mock.lastCall?.[1]);

beforeEach(() => {
	vi.resetAllMocks();
	vi.useFakeTimers({ now: at("07:30:20") });
	return () => vi.useRealTimers();
});

it("adds a trip with the minute it was added, and shows it", async () => {
	const { saveTrip, usePicked, useTrips } = await launch();
	saveTrip(LUNCH, "lunch");
	expect(saveTrip(TO_WORK, "work")).toBe(true);
	expect(useTrips.getState().trips).toEqual([
		{ ...LUNCH, id: "lunch", since: at("07:30") },
		{ ...TO_WORK, id: "work", since: at("07:30") },
	]);
	expect(usePicked.getState().picked?.id).toBe("work");
	expect(lastSaved().stops).toHaveLength(4);
});

it("puts a changed trip in place of the old one", async () => {
	const { noteArrival, saveTrip, useTrips } = await launch();
	saveTrip(TO_WORK, "work");
	noteArrival("work", { arrives: at("09:10"), run: at("09:00") });
	vi.setSystemTime(at("07:45"));
	saveTrip({ ...TO_WORK, to: CHATSWOOD }, "work");
	const { arrivals, stops, trips } = useTrips.getState();
	expect(trips).toEqual([
		{ ...TO_WORK, id: "work", since: at("07:45"), to: CHATSWOOD },
	]);
	expect(stops).toEqual([HORNSBY, MARTIN_PLACE]);
	// That was for the other station.
	expect(arrivals).toEqual({});
});

it("keeps a trip until its train gets there, even through another save", async () => {
	const { noteArrival, saveTrip, useTrips } = await launch();
	const ids = () => useTrips.getState().trips.map(({ id }) => id);
	saveTrip(TO_WORK, "work");
	noteArrival("work", { arrives: at("09:10"), run: at("09:00") });
	// It's told again each time the trip is looked at.
	setItem.mockClear();
	noteArrival("work", { arrives: at("09:10"), run: at("09:00") });
	expect(setItem).not.toHaveBeenCalled();
	vi.setSystemTime(at("09:05"));
	saveTrip(LUNCH, "lunch");
	expect(ids()).toEqual(["work", "lunch"]);
	vi.setSystemTime(at("09:10"));
	saveTrip(LUNCH, "late lunch");
	expect(ids()).toEqual(["lunch", "late lunch"]);
	expect(lastSaved().arrivals).toEqual({});
});

it("reads what an earlier version saved, and leaves it as it was", async () => {
	const { when, ...stations } = TO_WORK;
	const older = { trips: [{ ...when, ...stations, id: "work", usual: 480 }] };
	vi.resetModules();
	getItem.mockImplementation((key) =>
		key === "trips" ? JSON.stringify(older) : null
	);
	const { deleteTrip, useTrips } = await import("./trips-store");
	expect(useTrips.getState().trips).toMatchObject([
		{ ...TO_WORK, train: { departs: 480 } },
	]);
	deleteTrip("work");
	expect(setItem).toHaveBeenCalledOnce();
	expect(setItem.mock.lastCall?.[0]).not.toBe("trips");
});

it("never erases a trip it can't read", async () => {
	const newer = { id: "newer", stops: ["a", "b", "c"] };
	const { deleteTrip, saveTrip } = await launch({ trips: [newer] });
	saveTrip(TO_WORK, "work");
	expect(lastSaved().trips).toContainEqual(newer);
	deleteTrip("work");
	expect(lastSaved().trips).toEqual([newer]);
});

it("only tells the rider when something they asked for isn't saved", async () => {
	const { noteArrival, saveTrip } = await launch();
	setItem.mockImplementation(() => {
		throw new Error("The keychain is locked");
	});
	noteArrival("work", { arrives: at("09:10"), run: at("09:00") });
	expect(alert).not.toHaveBeenCalled();
	expect(saveTrip(TO_WORK)).toBe(false);
	expect(alert).toHaveBeenCalledOnce();
});
