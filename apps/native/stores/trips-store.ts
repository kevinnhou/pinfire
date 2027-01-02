import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { Trip } from "@pinfire/trips/trip";
import { create } from "zustand";

import { minuteOf } from "../lib/clock";
import type { Arrival, PickedTrip, Saved, SavedTrip } from "../lib/trips";
import { inOrder, readTrips, toSave } from "../lib/trips";
import { createPhoneStore } from "./phone-store";

/** Enough to tell which stations they use most, and to notice when that changes. */
const MOST_STOPS = 60;

const { change, note, store } = createPhoneStore<Saved>({
	failure: "Couldn't save your trips",
	key: "saved-trips",
	olderKey: "trips",
	read: readTrips,
	toSave,
});

/** The trips a rider has added. */
export const useTrips = store;

/** The trip they switched to. It's only for now, so it isn't saved. */
export const usePicked = create<{ picked: PickedTrip | null }>()(() => ({
	picked: null,
}));

/** Shows a trip on Pulse ahead of the one that comes up first. */
export const pickTrip = (id: string) => {
	const [first] = inOrder(store.getState(), Date.now());
	usePicked.setState({ picked: first ? { id, insteadOf: first.run } : null });
};

/** What's known about the arrivals of trips there still are. */
const arrivalsOf = (trips: readonly SavedTrip[]): Saved["arrivals"] => {
	const { arrivals } = store.getState();
	return Object.fromEntries(
		trips.flatMap(({ id }) => (arrivals[id] ? [[id, arrivals[id]]] : []))
	);
};

/** Adds a trip, or puts it in place of the one with that ID, and shows it. */
export const saveTrip = (trip: Trip, id = String(Date.now())): boolean => {
	const now = Date.now();
	const { stops } = store.getState();
	const added = { ...trip, id, since: minuteOf(now) * MINUTE_MS };
	// Trips that are over go at the same time.
	const due = inOrder(store.getState(), now).map((saved) => saved.trip);
	const others = due.filter((saved) => saved.id !== id);
	const isNew = others.length === due.length;
	const isSaved = change({
		arrivals: arrivalsOf(others),
		stops: isNew ? [...stops, trip.from, trip.to].slice(-MOST_STOPS) : stops,
		trips: [...others, added],
	});
	if (isSaved) {
		pickTrip(id);
	}
	return isSaved;
};

export const deleteTrip = (id: string): boolean => {
	const trips = store.getState().trips.filter((trip) => trip.id !== id);
	return change({ arrivals: arrivalsOf(trips), trips });
};

/** Remembers when a trip gets there, as it stays on Pulse until then. */
export const noteArrival = (id: string, arrival: Arrival) => {
	const { arrivals } = store.getState();
	const known = arrivals[id];
	if (known?.run !== arrival.run || known.arrives !== arrival.arrives) {
		note({ arrivals: { ...arrivals, [id]: arrival } });
	}
};
