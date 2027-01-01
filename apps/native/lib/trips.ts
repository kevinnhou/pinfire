import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { Trip } from "@pinfire/trips/trip";
import { nextRun } from "@pinfire/trips/trip";
import { z } from "zod";
import { isStation } from "./playback/stations";

/** A trip the rider has added. */
export interface SavedTrip extends Trip {
	id: string;
}

const station = z.string().refine(isStation);
const minuteOfDay = z
	.int()
	.min(0)
	.max(24 * 60 - 1);

const tripSchema = z.object({
	days: z.array(z.literal([0, 1, 2, 3, 4, 5, 6])).min(1),
	from: station,
	goal: z.object({
		kind: z.literal(["arrive-by", "depart-around"]),
		time: minuteOfDay,
	}),
	id: z.string(),
	to: station,
	usual: minuteOfDay.optional().catch(undefined),
});

/** Trips from storage. A damaged one doesn't take the others with it. */
export const readTrips = (saved: string | null): { trips: SavedTrip[] } => {
	let found: unknown;
	try {
		found = JSON.parse(saved ?? "");
	} catch {
		// Nothing saved yet, or it's damaged.
	}
	const { trips } = z
		.object({ trips: z.array(z.unknown()) })
		.catch({ trips: [] })
		.parse(found);
	return {
		trips: trips.flatMap((trip) => tripSchema.safeParse(trip).data ?? []),
	};
};

/** Around a time, the train can leave after it, so the trip isn't over yet. */
const STILL_ON_MS = 30 * MINUTE_MS;

/** The moment a trip is next for, or still on. */
export const currentRun = (
	trip: Pick<Trip, "days" | "goal">,
	now: number
): number => {
	const run = nextRun(
		trip,
		trip.goal.kind === "depart-around" ? now - STILL_ON_MS : now
	);
	if (run === undefined) {
		throw new Error("A trip needs at least one day");
	}
	return run;
};

/** A trip and the moment it's next for. */
export interface DueTrip {
	run: number;
	trip: SavedTrip;
}

/** A trip the rider switched to. */
export interface PickedTrip {
	id: string;
	/** The run that was due first at the time. Once it has passed, so has the pick. */
	insteadOf: number;
}

/** Trips in the order they come up. */
export const inOrder = (trips: readonly SavedTrip[], now: number): DueTrip[] =>
	trips
		.map((trip) => ({ run: currentRun(trip, now), trip }))
		.sort((a, b) => a.run - b.run);

/** The trip to show: the one they switched to, or the one that comes up first. */
export const shownTrip = (
	due: readonly DueTrip[],
	picked: PickedTrip | null
): DueTrip | undefined => {
	const [first] = due;
	return (
		(picked?.insteadOf === first?.run &&
			due.find(({ trip }) => trip.id === picked?.id)) ||
		first
	);
};
