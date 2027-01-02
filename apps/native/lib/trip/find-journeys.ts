/** Asks PINFIRE's server for timetabled journeys. It only sends the stations and the time. */
import { env } from "@pinfire/env/native";
import type { Goal } from "@pinfire/trips/trip";
import { z } from "zod";

import type { Journey } from "../journey";

export interface Search {
	at: number;
	from: string;
	kind: Goal["kind"];
	to: string;
}

export type Find = (search: Search) => Promise<Journey[]>;

const LONGEST_WAIT_MS = 15_000;
/** Timetables rarely change, so going back to a time doesn't ask again. */
const KEEP_MS = 10 * 60_000;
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
		.min(1),
});

/** How Convex answers over HTTP. */
const answerSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("success"),
		value: z.array(journeySchema),
	}),
	z.object({ errorMessage: z.string(), status: z.literal("error") }),
]);

const ask: Find = async (search) => {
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
		const answer = answerSchema.parse(await response.json());
		if (answer.status === "error") {
			throw new Error(answer.errorMessage);
		}
		return answer.value;
	} finally {
		clearTimeout(timer);
	}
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
