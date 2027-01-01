import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { Trip, When } from "@pinfire/trips/trip";
import { nextRun } from "@pinfire/trips/trip";
import { z } from "zod";
import { isStation } from "./playback/stations";

/** A trip the rider has added. */
export type SavedTrip = Trip & { id: string };

/** What's kept on the phone. */
export interface Saved {
	/** Where their last trips started and ended, the latest at the end. */
	stops: string[];
	trips: SavedTrip[];
}

const station = z.string().refine(isStation);
const minuteOfDay = z
	.int()
	.min(0)
	.max(24 * 60 - 1);

const tripSchema = z
	.object({
		from: station,
		goal: z.object({
			kind: z.literal(["arrive-by", "depart-around"]),
			time: minuteOfDay,
		}),
		id: z.string(),
		to: station,
		usual: minuteOfDay.optional().catch(undefined),
	})
	.and(
		z.union([
			z.object({ date: z.iso.date() }),
			z.object({ days: z.array(z.literal([0, 1, 2, 3, 4, 5, 6])).min(1) }),
		])
	);

/** Trips from storage. A damaged one doesn't take the others with it. */
export const readTrips = (saved: string | null): Saved => {
	let found: unknown;
	try {
		found = JSON.parse(saved ?? "");
	} catch {
		// Nothing saved yet, or it's damaged.
	}
	const list = z.array(z.unknown()).catch([]);
	const { stops, trips } = z
		.object({ stops: list, trips: list })
		.catch({ stops: [], trips: [] })
		.parse(found);
	return {
		stops: stops.flatMap((stop) => station.safeParse(stop).data ?? []),
		trips: trips.flatMap((trip) => tripSchema.safeParse(trip).data ?? []),
	};
};

/** Around a time, the train can leave after it, so the trip isn't over yet. */
const STILL_ON_MS = 30 * MINUTE_MS;

/** The moment a trip is next for, or still on. Nothing once it's over. */
export const currentRun = (when: When, now: number): number | undefined =>
	nextRun(when, when.goal.kind === "depart-around" ? now - STILL_ON_MS : now);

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

/** Trips in the order they come up, without the ones that are over. */
export const inOrder = (trips: readonly SavedTrip[], now: number): DueTrip[] =>
	trips
		.flatMap((trip) => {
			const run = currentRun(trip, now);
			return run === undefined ? [] : [{ run, trip }];
		})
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

/** With fewer stations than this, there's no telling which they use most. */
const POPULAR_COUNT = 5;

/** The stations they use most, the most used first. */
export const popularStops = (
	{ stops, trips }: Saved,
	except?: string
): string[] => {
	const uses = new Map<string, number>();
	const count = (stop: string, times: number) =>
		uses.set(stop, (uses.get(stop) ?? 0) + times);
	// The latest first, which then wins a tie.
	for (const stop of [...stops].reverse()) {
		count(stop, 1);
	}
	for (const trip of trips) {
		if ("days" in trip) {
			count(trip.from, trip.days.length);
			count(trip.to, trip.days.length);
		}
	}
	const popular = [...uses]
		.filter(([stop]) => stop !== except)
		.sort(([, a], [, b]) => b - a);
	return popular.length < POPULAR_COUNT
		? []
		: popular.slice(0, POPULAR_COUNT).map(([stop]) => stop);
};
