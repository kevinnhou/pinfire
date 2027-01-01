import { create } from "zustand";

import type { PickedTrip, SavedTrip } from "../lib/trips";
import { inOrder, readTrips } from "../lib/trips";
import { createPhoneStore } from "./phone-store";

/** Enough to tell which stations they use most, and to notice when that changes. */
const MOST_STOPS = 60;

const { change, store } = createPhoneStore({
	failure: "Couldn't save your trips",
	key: "trips",
	read: readTrips,
});

/** The trips a rider has added. */
export const useTrips = store;

/** The trip they switched to. It's only for now, so it isn't saved. */
export const usePicked = create<{ picked: PickedTrip | null }>()(() => ({
	picked: null,
}));

/** Shows a trip on Pulse ahead of the one that comes up first. */
export const pickTrip = (id: string) => {
	const [first] = inOrder(store.getState().trips, Date.now());
	usePicked.setState({ picked: first ? { id, insteadOf: first.run } : null });
};

/** Adds a trip, or puts it in place of the one with its ID, and shows it. */
export const saveTrip = (trip: SavedTrip): boolean => {
	const { stops, trips } = store.getState();
	// Trips that are over go at the same time.
	const due = inOrder(trips, Date.now()).map((saved) => saved.trip);
	const isNew = due.every(({ id }) => id !== trip.id);
	const isSaved = change(
		isNew
			? {
					stops: [...stops, trip.from, trip.to].slice(-MOST_STOPS),
					trips: [...due, trip],
				}
			: { trips: due.map((saved) => (saved.id === trip.id ? trip : saved)) }
	);
	if (isSaved) {
		pickTrip(trip.id);
	}
	return isSaved;
};

export const deleteTrip = (id: string): boolean =>
	change({ trips: store.getState().trips.filter((trip) => trip.id !== id) });
