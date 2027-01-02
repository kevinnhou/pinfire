/** Who moves the map: the app, or the rider once they've moved it themselves. */
import type { Trip } from "@pinfire/trips/trip";

/** What the map is about. */
export interface Subject {
	trip: Trip;
	/** Where the trip shows, and for when. */
	view: string;
}

export interface Owner {
	/** Nobody's until the app has somewhere to go or the rider moves the map. */
	by: "app" | "nobody" | "rider";
	/** Nothing without a trip. */
	subject?: Subject;
}

/**
 * Whether the rider has asked to see something else. Another train for the same
 * time is. Another time isn't, even though it undoes the train they'd picked.
 */
const isNew = (before: Subject, { trip, view }: Subject): boolean =>
	before.view !== view ||
	before.trip.from !== trip.from ||
	before.trip.to !== trip.to ||
	(before.trip.when === trip.when && before.trip.train !== trip.train);

/**
 * Something new to look at gives the app the map. Anything else, such as trains
 * arriving for the same trip, leaves it with whoever has it.
 */
export const ownerFor = (owner: Owner, subject?: Subject): Owner => {
	const isSame =
		owner.subject && subject
			? !isNew(owner.subject, subject)
			: owner.subject === subject;
	return { by: isSame ? owner.by : "app", subject };
};
