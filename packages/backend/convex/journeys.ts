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

/** One service, from getting on to getting off. Stations are TfNSW stop IDs. */
const ride = v.object({
	arrives: v.number(),
	departs: v.number(),
	from: v.string(),
	line: v.string(),
	mode: v.union(v.literal("train"), v.literal("metro")),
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
	rides: v.array(ride),
});

/** The operators PINFIRE covers. */
const MODES = { SMNW: "metro", x0001: "train" } as const;

const time = z.iso.datetime().transform((text) => Date.parse(text));
const station = z.object({ id: z.string() });

/** Any leg, including walks, which have no operator. */
const legSchema = z.looseObject({
	transportation: z.looseObject({
		operator: z.object({ id: z.string() }).optional(),
	}),
});

const answerSchema = z.object({
	journeys: z.array(z.object({ legs: z.array(legSchema).min(1) })).optional(),
	systemMessages: z
		.array(z.object({ text: z.string(), type: z.string() }))
		.default([]),
});

/** A leg with one of the operators PINFIRE covers. */
const rideSchema = z
	.object({
		destination: z.object({ arrivalTimePlanned: time, parent: station }),
		origin: z.object({
			departureTimePlanned: time,
			parent: station,
			properties: z.object({ platformName: z.string() }),
		}),
		transportation: z.object({
			destination: z.object({ name: z.string() }),
			disassembledName: z.string(),
			operator: z.object({ id: z.enum(["SMNW", "x0001"]) }),
		}),
	})
	.transform(
		({ destination, origin, transportation }): Infer<typeof ride> => ({
			arrives: destination.arrivalTimePlanned,
			departs: origin.departureTimePlanned,
			from: origin.parent.id,
			line: transportation.disassembledName,
			mode: MODES[transportation.operator.id],
			platform: origin.properties.platformName,
			to: destination.parent.id,
			towards: transportation.destination.name,
		})
	);

const isCovered = ({ transportation }: z.infer<typeof legSchema>) =>
	Object.hasOwn(MODES, transportation.operator?.id ?? "");

/** Reads a Trip Planner answer. Throws if it's an error or has changed shape. */
const readJourneys = (answer: unknown): Infer<typeof journey>[] => {
	const { journeys, systemMessages } = answerSchema.parse(answer);
	if (!journeys) {
		const reasons = systemMessages.map(({ text }) => text).join(", ");
		throw new Error(`Trip Planner gave no journeys: ${reasons}`);
	}

	// Trip Planner can't leave out intercity trains or walks between stations.
	return journeys
		.filter(({ legs }) => legs.every(isCovered))
		.map(({ legs }) => {
			const rides = legs.map((leg) => rideSchema.parse(leg));
			return {
				arrives: Math.max(...rides.map(({ arrives }) => arrives)),
				departs: Math.min(...rides.map(({ departs }) => departs)),
				rides,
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
