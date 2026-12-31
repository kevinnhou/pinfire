import { z } from "zod";

/** What can be picked with a minus and a plus, in minutes. */
export const MINUTES = {
	earliness: { least: 0, most: 30 },
	longestWalk: { least: 0, most: 30 },
	shortestChange: { least: 2, most: 20 },
	travelTime: { least: 1, most: 120 },
} as const;

const minutes = (setting: keyof typeof MINUTES, standard: number) =>
	z
		.int()
		.min(MINUTES[setting].least)
		.max(MINUTES[setting].most)
		.catch(standard);

const settingsSchema = z.object({
	appearance: z.enum(["system", "light", "dark"]).catch("system"),
	/** How long before the train the rider wants to reach the station. */
	earliness: minutes("earliness", 2),
	intercity: z.boolean().catch(true),
	/** The longest walk between two stations on a trip. 0 means none. */
	longestWalk: minutes("longestWalk", 10),
	/** The least time to change trains. Trip Planner itself allows 2. */
	shortestChange: minutes("shortestChange", 2),
	/** Whether to hear about delays that don't change what the rider does. */
	smallDelays: z.boolean().catch(false),
	/** How the rider gets to the station. "set" uses their own `travelTime`. */
	travel: z.enum(["walk", "drive", "set"]).catch("walk"),
	travelTime: minutes("travelTime", 10),
});

export type Settings = z.infer<typeof settingsSchema>;

/** Settings from storage. Anything missing or damaged falls back by itself. */
export const readSettings = (saved: string | null): Settings => {
	let settings: unknown;
	try {
		settings = JSON.parse(saved ?? "");
	} catch {
		// Nothing saved yet, or it's damaged.
	}
	return settingsSchema.parse(
		typeof settings === "object" && settings ? settings : {}
	);
};
