import { PREFERENCES, STANDARD_EARLINESS } from "@pinfire/trips/suggest";
import { z } from "zod";

const between = (least: number, most: number) =>
	Array.from({ length: most - least + 1 }, (_, step) => least + step);

interface Minutes {
	/** In order, from the least. */
	choices: readonly number[];
	/** What it does, when the name isn't enough. */
	detail?: string;
	label: string;
	/** What to show in place of 0. */
	none?: string;
	/** What it starts at. */
	standard: number;
}

/** How long the rider takes to their station, when their location can't tell. */
export const TRAVEL_TIME: Minutes = {
	choices: between(1, 120),
	label: "Time to your station",
	standard: 10,
};

/**
 * Every other setting in minutes, in the order they're listed. The settings page
 * and what's stored both come from here.
 */
export const MINUTES = [
	{
		choices: between(0, 30),
		detail: "How long before your train you want to be there",
		label: "Reach the station early",
		name: "earliness",
		standard: STANDARD_EARLINESS,
	},
	{
		...PREFERENCES.extra,
		detail: "How early to be there if missing your train costs over 20 min",
		label: "Extra time",
		name: "extra",
		none: "None",
	},
	{
		...PREFERENCES.backup,
		detail: "How much earlier to leave so there's another train behind yours",
		label: "Have a backup",
		name: "backup",
		none: "Never",
	},
	{
		...PREFERENCES.early,
		detail: "For trips around a time, how early your train can be",
		label: "Leave before the time",
		name: "early",
		none: "Never",
	},
	{
		choices: between(0, 30),
		detail: "Spare time where you get off",
		label: "Arrive early",
		name: "arriveEarly",
		standard: 0,
	},
	{
		// Trip Planner itself allows 2.
		choices: between(2, 20),
		detail: "The least you need between trains",
		label: "Time to change",
		name: "shortestChange",
		standard: 2,
	},
	{
		choices: between(0, 30),
		detail:
			"The longest walk to change at another station, such as Gadigal to Town Hall",
		label: "Walk between stations",
		name: "longestWalk",
		none: "Never",
		standard: 10,
	},
] as const satisfies readonly (Minutes & { name: string })[];

const minutes = ({ choices, standard }: Minutes) =>
	z
		.number()
		.refine((value) => choices.includes(value))
		.catch(standard);

const listed = Object.fromEntries(
	MINUTES.map((setting) => [setting.name, minutes(setting)])
) as Record<(typeof MINUTES)[number]["name"], ReturnType<typeof minutes>>;

const settingsSchema = z.object({
	...listed,
	appearance: z.enum(["system", "light", "dark"]).catch("system"),
	intercity: z.boolean().catch(true),
	/** How fast a trip plays on the map. */
	playbackSpeed: z.enum(["slower", "normal", "faster"]).catch("normal"),
	/** Whether to hear about delays that don't change what the rider does. */
	smallDelays: z.boolean().catch(false),
	/** How the rider gets to the station. "set" always uses their own `travelTime`. */
	travel: z.enum(["walk", "drive", "set"]).catch("walk"),
	travelTime: minutes(TRAVEL_TIME),
});

export type Settings = z.infer<typeof settingsSchema>;

/** The settings that a plan depends on. */
export const planSettings = ({
	arriveEarly,
	backup,
	earliness,
	early,
	extra,
	intercity,
	longestWalk,
	shortestChange,
}: Settings) => ({
	arriveEarly,
	backup,
	earliness,
	early,
	extra,
	intercity,
	longestWalk,
	shortestChange,
});

export type PlanSettings = ReturnType<typeof planSettings>;

const STANDARD = settingsSchema.parse({});

/**
 * What to store. Only what differs from the standard, so a better standard later
 * reaches everyone who never changed it.
 */
export const toSave = (settings: Settings): Partial<Settings> =>
	Object.fromEntries(
		Object.entries(settings).filter(
			([name, value]) => value !== STANDARD[name as keyof Settings]
		)
	);

/** Settings from storage. Anything missing or damaged falls back by itself. */
export const readSettings = (saved: string | null): Settings => {
	let settings: unknown;
	try {
		settings = JSON.parse(saved ?? "");
	} catch {
		// Nothing saved yet, or it's damaged.
	}
	return settingsSchema.parse(z.looseObject({}).catch({}).parse(settings));
};
