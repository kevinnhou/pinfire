/** Asks PINFIRE's server for timetabled journeys. It only sends the stations and the time. */
import { env } from "@pinfire/env/native";
import type { Journey } from "@pinfire/trips/journey";
import type { Goal } from "@pinfire/trips/trip";
import { z } from "zod";

export interface Search {
	at: number;
	from: string;
	kind: Goal["kind"];
	to: string;
}

export type Find = (search: Search) => Promise<Journey[]>;

/** PINFIRE's server couldn't be reached. */
class NetworkError extends Error {}

/**
 * Why a search failed:
 * - `network`: the phone couldn't reach PINFIRE's server
 * - `timetable`: the server answered, but not with any journeys
 */
export type Failure = "network" | "timetable";

export const failureOf = (error: unknown): Failure =>
	error instanceof NetworkError ? "network" : "timetable";

const LONGEST_WAIT_MS = 15_000;
/** Timetables rarely change, so going back to a time doesn't ask again. */
export const KEEP_MS = 10 * 60_000;
const MOST_KEPT = 50;

const times = { arrives: z.number(), departs: z.number() };
const ends = { ...times, from: z.string(), to: z.string() };

const journeySchema = z.object({
	...times,
	legs: z
		.array(
			z.discriminatedUnion("mode", [
				z.object({
					...ends,
					mode: z.literal("walk"),
					path: z.array(z.object({ lat: z.number(), lon: z.number() })),
				}),
				z.object({
					...ends,
					line: z.string(),
					mode: z.literal(["intercity", "metro", "train"]),
					platform: z.string(),
					stops: z.array(z.object({ ...times, station: z.string() })),
				}),
			])
		)
		.refine((legs) => legs.some(({ mode }) => mode !== "walk")),
});

/** How Convex answers over HTTP. */
const answerSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("success"),
		value: z.array(journeySchema),
	}),
	z.object({ errorMessage: z.string(), status: z.literal("error") }),
]);

/** The server's answer, whatever it says. */
const post = async (search: Search): Promise<string> => {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), LONGEST_WAIT_MS);
	try {
		const response = await fetch(`${env.EXPO_PUBLIC_CONVEX_URL}/api/action`, {
			body: JSON.stringify({
				args: search,
				format: "json",
				path: "journeys:find",
			}),
			headers: { "Content-Type": "application/json" },
			method: "POST",
			signal: controller.signal,
		});
		return await response.text();
	} catch (cause) {
		throw new NetworkError("Couldn't reach the server", { cause });
	} finally {
		clearTimeout(timer);
	}
};

const ask: Find = async (search) => {
	const answer = answerSchema.parse(JSON.parse(await post(search)));
	if (answer.status === "error") {
		throw new Error(answer.errorMessage);
	}
	return answer.value;
};

const kept = new Map<string, { at: number; journeys: Promise<Journey[]> }>();

export const findJourneys: Find = (search) => {
	const { at, from, kind, to } = search;
	const key = [from, to, kind, at].join(" ");
	const known = kept.get(key);
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.journeys;
	}
	const journeys = ask(search);
	const entry = { at: Date.now(), journeys };
	kept.delete(key);
	kept.set(key, entry);
	journeys.catch(() => {
		if (kept.get(key) === entry) {
			kept.delete(key);
		}
	});
	const [oldest] = kept.keys();
	if (kept.size > MOST_KEPT) {
		kept.delete(oldest);
	}
	return journeys;
};
