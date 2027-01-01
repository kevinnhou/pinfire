import type { SavedTrip } from "../lib/trips";
import { readTrips } from "../lib/trips";
import { createPhoneStore } from "./phone-store";

const { change, store } = createPhoneStore({
	failure: "Couldn't save your trip",
	key: "trips",
	read: readTrips,
});

/** The trips a rider has added. */
export const useTrips = store;

/** Adds a trip, or puts it in place of the one with its ID. */
export const saveTrip = (trip: SavedTrip): boolean => {
	const { trips } = store.getState();
	const isNew = trips.every(({ id }) => id !== trip.id);
	return change({
		trips: isNew
			? [...trips, trip]
			: trips.map((saved) => (saved.id === trip.id ? trip : saved)),
	});
};
