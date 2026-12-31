import { toSydney } from "@pinfire/trips/sydney-time";
import type { Infer } from "convex/values";
import { v } from "convex/values";
import { z } from "zod";

import { action } from "./_generated/server";

const TRIP_PLANNER = "https://api.transport.nsw.gov.au/v1/tp/trip";

/** Asking for more than this gets fewer back. */
const MOST_JOURNEYS = "6";

/** Light rail, buses, coaches, ferries and school buses. */
const EXCLUDED_MODES = [4, 5, 7, 9, 11];

/** From one station to another. Stations are TfNSW stop IDs. */
const walk = v.object({
	arrives: v.number(),
	departs: v.number(),
	from: v.string(),
	mode: v.literal("walk"),
	to: v.string(),
});

/** One service, from getting on to getting off. */
const ride = v.object({
	arrives: v.number(),
	departs: v.number(),
	from: v.string(),
	line: v.string(),
	mode: v.union(v.literal("intercity"), v.literal("metro"), v.literal("train")),
	/** Where the rider boards, such as "Platform 3". */
	platform: v.string(),
	to: v.string(),
	/** Where the service is headed, as its signs say. */
	towards: v.string(),
});

/** Times are when it's due, not live, in epoch milliseconds. */
const journey = v.object({
	arrives: v.number(),
	departs: v.number(),
	legs: v.array(v.union(ride, walk)),
});

/** The operators PINFIRE covers. */
const MODES = {
	SMNW: "metro",
	X0000: "intercity",
	x0001: "train",
} as const;

/** Trip Planner's kinds of walk. */
const FOOTPATHS = [99, 100];

const time = z.iso.datetime().transform((text) => Date.parse(text));

/** A platform inside a station, or the station itself at the end of a walk. */
const stationSchema = z
	.looseObject({
		id: z.string(),
		parent: z.object({ id: z.string() }).optional(),
		type: z.string(),
	})
	.transform((place) =>
		place.type === "platform" && place.parent ? place.parent.id : place.id
	);

/** Any leg. Walks have no operator. */
const legSchema = z.looseObject({
	transportation: z.looseObject({
		operator: z.object({ id: z.string() }).optional(),
		product: z.object({ class: z.number() }).optional(),
	}),
});

const answerSchema = z.object({
	journeys: z.array(z.object({ legs: z.array(legSchema).min(1) })).optional(),
	systemMessages: z
		.array(z.object({ text: z.string(), type: z.string() }))
		.default([]),
});

const endsSchema = z
	.object({
		destination: z.looseObject({ arrivalTimePlanned: time }),
		origin: z.looseObject({ departureTimePlanned: time }),
	})
	.transform(({ destination, origin }) => ({
		arrives: destination.arrivalTimePlanned,
		departs: origin.departureTimePlanned,
		from: stationSchema.parse(origin),
		to: stationSchema.parse(destination),
	}));

/** A leg with one of the operators PINFIRE covers. */
const serviceSchema = z
	.object({
		origin: z.object({
			properties: z.object({ platformName: z.string() }),
		}),
		transportation: z.object({
			destination: z.object({ name: z.string() }),
			disassembledName: z.string(),
			operator: z.object({ id: z.enum(["SMNW", "X0000", "x0001"]) }),
		}),
	})
	.transform(({ origin, transportation }) => ({
		line: transportation.disassembledName,
		mode: MODES[transportation.operator.id],
		platform: origin.properties.platformName,
		towards: transportation.destination.name,
	}));

type Leg = z.infer<typeof legSchema>;

const isRide = ({ transportation }: Leg) =>
	Object.hasOwn(MODES, transportation.operator?.id ?? "");

const isWalk = ({ transportation }: Leg) =>
	FOOTPATHS.includes(transportation.product?.class ?? 0);

const readLeg = (leg: Leg): Infer<typeof ride> | Infer<typeof walk> => {
	const ends = endsSchema.parse(leg);
	return isWalk(leg)
		? { ...ends, mode: "walk" }
		: { ...ends, ...serviceSchema.parse(leg) };
};

/** Reads a Trip Planner answer. Throws if it's an error or has changed shape. */
const readJourneys = (answer: unknown): Infer<typeof journey>[] => {
	const { journeys, systemMessages } = answerSchema.parse(answer);
	if (!journeys) {
		const reasons = systemMessages.map(({ text }) => text).join(", ");
		throw new Error(`Trip Planner gave no journeys: ${reasons}`);
	}

	// Trip Planner can't leave out regional trains, or walking the whole way.
	return journeys
		.filter(
			({ legs }) =>
				legs.some(isRide) && legs.every((leg) => isRide(leg) || isWalk(leg))
		)
		.map((found) => {
			const legs = found.legs.map(readLeg);
			return {
				arrives: Math.max(...legs.map(({ arrives }) => arrives)),
				departs: Math.min(...legs.map(({ departs }) => departs)),
				legs,
			};
		});
};

/** Timetabled journeys between two stations that suit a trip's goal. */
export const find = action({
	args: {
		at: v.number(),
		from: v.string(),
		kind: v.union(v.literal("arrive-by"), v.literal("depart-around")),
		to: v.string(),
	},
	returns: v.array(journey),
	handler: async (_ctx, { at, from, kind, to }) => {
		const key = process.env.TFNSW_API_KEY;
		if (!key) {
			throw new Error("TFNSW_API_KEY isn't set on this deployment");
		}

		const clock = new Date(toSydney(at)).toISOString();
		const query = new URLSearchParams({
			calcNumberOfTrips: MOST_JOURNEYS,
			coordOutputFormat: "EPSG:4326",
			depArrMacro: kind === "arrive-by" ? "arr" : "dep",
			excludedMeans: "checkbox",
			itdDate: clock.slice(0, 10).replaceAll("-", ""),
			itdTime: clock.slice(11, 16).replace(":", ""),
			name_destination: to,
			name_origin: from,
			outputFormat: "rapidJSON",
			TfNSWTR: "true",
			type_destination: "stop",
			type_origin: "stop",
		});
		for (const mode of EXCLUDED_MODES) {
			query.set(`exclMOT_${mode}`, "1");
		}

		const response = await fetch(`${TRIP_PLANNER}?${query}`, {
			headers: { Authorization: `apikey ${key}` },
		});
		if (!response.ok) {
			throw new Error(`Trip Planner answered ${response.status}`);
		}
		return readJourneys(await response.json());
	},
});
