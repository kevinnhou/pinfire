import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type {
	Goal,
	Once,
	Train,
	Trip,
	Weekly,
	When,
} from "@pinfire/trips/trip";
import { nextRun } from "@pinfire/trips/trip";
import { z } from "zod";

import { isStation } from "./station-index";

/** A trip the rider has added. */
export interface SavedTrip extends Trip {
	id: string;
	/**
	 * When they added or last changed it. Trains that had gone by then were never
	 * on offer, so they aren't suggested for it later either.
	 */
	since: number;
}

/** When a trip gets there, on one of the times it runs. */
export interface Arrival {
	arrives: number;
	run: number;
}

/** What's kept on the phone. */
export interface Saved {
	/** By trip, for the last run a train was found for. */
	arrivals: Record<string, Arrival>;
	/** Where their last trips started and ended, the latest at the end. */
	stops: string[];
	trips: SavedTrip[];
	/** Trips this version of the app can't read, for one that can. */
	unread: unknown[];
}

/** Zod drops what it isn't told about, so leaving a field out is a type error. */
type Shape<T> = Record<keyof T, z.ZodType>;

const stationSchema = z.string().refine(isStation);
const minuteSchema = z
	.int()
	.min(0)
	.max(24 * 60 - 1);

const goalSchema = z.object({
	kind: z.literal(["arrive-by", "depart-around"]),
	time: minuteSchema,
} satisfies Shape<Goal>);
const whenSchema = z.union([
	z.object({
		date: z.iso.date(),
		goal: goalSchema,
	} satisfies Shape<Once>),
	z.object({
		days: z.array(z.literal([0, 1, 2, 3, 4, 5, 6])).min(1),
		goal: goalSchema,
	} satisfies Shape<Weekly>),
]);
const trainSchema = z.object({
	departs: minuteSchema,
	rides: z.array(z.object({ from: z.string(), line: z.string() })),
} satisfies Shape<Train>);

const savedTripSchema = z.object({
	from: stationSchema,
	id: z.string(),
	since: z.number(),
	to: stationSchema,
	train: trainSchema.optional().catch(undefined),
	when: whenSchema,
} satisfies Shape<SavedTrip>);

/** How trips were kept until January 2027, with everything side by side. */
const flatTripSchema = z
	.object({
		from: stationSchema,
		id: z.string(),
		to: stationSchema,
		usual: minuteSchema.optional().catch(undefined),
	})
	.and(whenSchema)
	.transform(
		({ from, id, to, usual, ...rest }): SavedTrip => ({
			from,
			id,
			since: 0,
			to,
			train: usual === undefined ? undefined : { departs: usual, rides: [] },
			when: rest,
		})
	);

const tripSchema = z.union([savedTripSchema, flatTripSchema]);

const list = z.array(z.unknown()).catch([]);
const savedSchema = z.object({
	arrivals: z
		.record(z.string(), z.object({ arrives: z.number(), run: z.number() }))
		.catch({}),
	stops: list,
	trips: list,
});

/** Trips from storage. One that can't be read doesn't take the others with it. */
export const readTrips = (saved: string | null): Saved => {
	let found: unknown;
	try {
		found = JSON.parse(saved ?? "");
	} catch {
		// Nothing saved yet, or it's damaged.
	}
	const { arrivals, stops, trips } = savedSchema
		.catch({ arrivals: {}, stops: [], trips: [] })
		.parse(found);
	const read = trips.map((trip) => tripSchema.safeParse(trip));
	return {
		arrivals,
		stops: stops.flatMap((stop) => stationSchema.safeParse(stop).data ?? []),
		trips: read.flatMap(({ data }) => data ?? []),
		unread: trips.filter((_, index) => !read[index].success),
	};
};

/** What to store, with the trips it couldn't read put back among the rest. */
export const toSave = ({ unread, trips, ...saved }: Saved) => ({
	...saved,
	trips: [...trips, ...unread],
});

/**
 * How long a trip around a time stays up when it's not known when its train gets
 * there. The train can leave after the time.
 */
const STILL_ON_MS = 30 * MINUTE_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * A run is over once its train gets there, or its time if that's later. Until the
 * app has looked that up, it takes as long as the last one did.
 */
const endOf = ({ goal }: When, run: number, arrival?: Arrival): number => {
	if (!arrival) {
		return goal.kind === "depart-around" ? run + STILL_ON_MS : run;
	}
	// A later one is only looked up once this one is over.
	return run < arrival.run
		? run
		: run + Math.max(0, arrival.arrives - arrival.run);
};

/**
 * The moment a trip is next for, or still on. Nothing once it's over. `arrival`
 * is the last one known for it.
 */
export const currentRun = (
	when: When,
	now: number,
	arrival?: Arrival
): number | undefined => {
	// From a day ago, as the last one may not be over.
	let run = nextRun(when, now - DAY_MS);
	while (run !== undefined && endOf(when, run, arrival) <= now) {
		run = nextRun(when, run);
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

/** Trips in the order they come up, without the ones that are over. */
export const inOrder = (
	{ arrivals, trips }: Pick<Saved, "arrivals" | "trips">,
	now: number
): DueTrip[] =>
	trips
		.flatMap((trip) => {
			const run = currentRun(trip.when, now, arrivals[trip.id]);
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
	{ stops, trips }: Pick<Saved, "stops" | "trips">,
	except?: string
): string[] => {
	const uses = new Map<string, number>();
	const count = (stop: string, times: number) =>
		uses.set(stop, (uses.get(stop) ?? 0) + times);
	// The latest first, which then wins a tie.
	for (const stop of [...stops].reverse()) {
		count(stop, 1);
	}
	for (const { from, to, when } of trips) {
		if ("days" in when) {
			count(from, when.days.length);
			count(to, when.days.length);
		}
	}
	const popular = [...uses]
		.filter(([stop]) => stop !== except)
		.sort(([, a], [, b]) => b - a);
	return popular.length < POPULAR_COUNT
		? []
		: popular.slice(0, POPULAR_COUNT).map(([stop]) => stop);
};
