import { toSydney } from "@pinfire/trips/sydney-time";
import type { Infer } from "convex/values";
import { v } from "convex/values";
import { z } from "zod";

import { action } from "./_generated/server";

const TRIP_PLANNER = "https://api.transport.nsw.gov.au/v1/tp/trip";

/** Asking for more than this gets fewer back. */
const MOST_JOURNEYS = "6";

/** With nothing around the time, Trip Planner answers with other days. */
const FARTHEST_MS = 6 * 60 * 60_000;

/** Light rail, buses, coaches, ferries and school buses. */
const EXCLUDED_MODES = [4, 5, 7, 9, 11];

/** From one station to another. Stations are TfNSW stop IDs. */
const walk = v.object({
	arrives: v.number(),
	departs: v.number(),
	from: v.string(),
	mode: v.literal("walk"),
	/** The way there, for drawing it on a map. */
	path: v.array(v.object({ lat: v.number(), lon: v.number() })),
	to: v.string(),
});

/** Where a service stops. At either end of a ride, both times are the same. */
const stopTime = v.object({
	arrives: v.number(),
	departs: v.number(),
	station: v.string(),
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
	/** Everywhere it stops on the way, with both ends. */
	stops: v.array(stopTime),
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

export type SentJourney = Infer<typeof journey>;

/** The operators PINFIRE covers. */
const MODES = new Map<string, Infer<typeof ride>["mode"]>([
	["SMNW", "metro"],
	["X0000", "intercity"],
	["x0001", "train"],
]);

/** Trip Planner's kinds of walk, which have no operator. */
const FOOTPATHS = [99, 100];

const time = z.iso.datetime().transform((text) => Date.parse(text));

const id = z.object({ id: z.string() });

/** The station ID, given either a station or one of its platforms. */
const stationId = z.union([
	z
		.looseObject({ parent: id, type: z.literal("platform") })
		.transform(({ parent }) => parent.id),
	z
		.looseObject({ id: z.string(), type: z.literal("stop") })
		.transform((stop) => stop.id),
]);

/** What a leg is, or nothing when PINFIRE doesn't cover it or can't tell. */
const modeSchema = z
	.union([
		z
			.object({ transportation: z.object({ operator: id }) })
			.transform(({ transportation }) => MODES.get(transportation.operator.id)),
		z
			.object({
				transportation: z.object({
					operator: z.undefined().optional(),
					product: z.object({ class: z.literal(FOOTPATHS) }),
				}),
			})
			.transform(() => "walk" as const),
	])
	.optional()
	.catch(undefined);

/** Any leg at all, so an odd one can't spoil the journeys without it. */
const legSchema = z
	.unknown()
	.transform((leg) => ({ leg, mode: modeSchema.parse(leg) }));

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
		from: stationId.parse(origin),
		to: stationId.parse(destination),
	}));

/** A place on a service's way. The ones it only passes have no times. */
const placeSchema = z
	.looseObject({
		arrivalTimePlanned: time.optional(),
		departureTimePlanned: time.optional(),
	})
	.transform((place): Infer<typeof stopTime>[] => {
		const { arrivalTimePlanned: arrives, departureTimePlanned: departs } =
			place;
		const either = arrives ?? departs;
		return either === undefined
			? []
			: [
					{
						arrives: arrives ?? either,
						departs: departs ?? either,
						station: stationId.parse(place),
					},
				];
	});

const serviceSchema = z
	.object({
		origin: z.object({
			properties: z.object({ platformName: z.string() }),
		}),
		stopSequence: z.array(placeSchema),
		transportation: z.object({
			destination: z.object({ name: z.string() }),
			disassembledName: z.string(),
		}),
	})
	.transform(({ origin, stopSequence, transportation }) => ({
		line: transportation.disassembledName,
		platform: origin.properties.platformName,
		stops: stopSequence.flat(),
		towards: transportation.destination.name,
	}));

const pathSchema = z
	.object({ coords: z.array(z.tuple([z.number(), z.number()])).min(2) })
	.transform(({ coords }) => coords.map(([lat, lon]) => ({ lat, lon })));

const readLeg = (
	leg: unknown,
	mode: Infer<typeof ride>["mode"] | "walk"
): Infer<typeof ride> | Infer<typeof walk> => {
	const ends = endsSchema.parse(leg);
	if (mode === "walk") {
		return { ...ends, mode, path: pathSchema.parse(leg) };
	}
	const service = serviceSchema.parse(leg);
	const { stops } = service;
	const isWhole =
		stops.length > 1 &&
		stops[0]?.station === ends.from &&
		stops.at(-1)?.station === ends.to;
	if (!isWhole) {
		throw new Error(`Stops don't run from ${ends.from} to ${ends.to}`);
	}
	return { ...ends, ...service, mode };
};

/** Reads a Trip Planner answer. Throws if it's an error or has changed shape. */
const readJourneys = (answer: unknown): SentJourney[] => {
	const { journeys, systemMessages } = answerSchema.parse(answer);
	if (!journeys) {
		const reasons = systemMessages.map(({ text }) => text).join(", ");
		throw new Error(`Trip Planner gave no journeys: ${reasons}`);
	}

	// Trip Planner can't leave out regional trains, or walking the whole way.
	return journeys.flatMap((found) => {
		const covered = found.legs.flatMap(({ leg, mode }) =>
			mode ? [{ leg, mode }] : []
		);
		if (
			covered.length < found.legs.length ||
			covered.every(({ mode }) => mode === "walk")
		) {
			return [];
		}
		const legs = covered.map(({ leg, mode }) => readLeg(leg, mode));
		return [
			{
				arrives: Math.max(...legs.map(({ arrives }) => arrives)),
				departs: Math.min(...legs.map(({ departs }) => departs)),
				legs,
			},
		];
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
		return readJourneys(await response.json()).filter(
			({ arrives, departs }) =>
				Math.abs((kind === "arrive-by" ? arrives : departs) - at) <= FARTHEST_MS
		);
	},
});
