/// <reference types="vite/client" />
import type { Journey } from "@pinfire/trips/journey";
import { isWithin } from "@pinfire/trips/limits";
import { convexTest } from "convex-test";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

// Trip Planner's answer for arriving by 9:00 on Monday 4 January 2027, cut down
// to four journeys: one all Sydney Trains and Metro, two that start on an
// intercity train and one that ends with a walk from Wynyard.
import hornsbyToMartinPlace from "../fixtures/hornsby-to-martin-place.json";
import { api } from "./_generated/api";
import type { SentJourney } from "./journeys";
import schema from "./schema";

// Leaves out multi-dot files: tests, type declarations and config.
const modules = import.meta.glob(["./**/*.{js,ts}", "!./**/*.*.*"]);
const at = (time: string) => Date.parse(`2027-01-04T${time}+11:00`);

const HORNSBY = "207720";
const MARTIN_PLACE = "200030";
const EPPING = "212110";
const stopAt = (station: string, arrives: string, departs = arrives) => ({
	arrives: at(arrives),
	departs: at(departs),
	station,
});
const viaChatswood = {
	arrives: at("08:48:48"),
	departs: at("08:12:00"),
	legs: [
		{
			arrives: at("08:35:36"),
			departs: at("08:12:00"),
			from: HORNSBY,
			line: "T9",
			mode: "train",
			platform: "Platform 1",
			stops: expect.any(Array),
			to: "206710",
			towards: "Central via Gordon",
		},
		{
			arrives: at("08:48:48"),
			departs: at("08:38:06"),
			from: "206710",
			line: "M1",
			mode: "metro",
			platform: "Platform 2",
			stops: [
				stopAt("206710", "08:38:06"),
				stopAt("206516", "08:41:06", "08:41:42"),
				stopAt("206044", "08:43:18", "08:44:00"),
				stopAt("200046", "08:46:30", "08:47:06"),
				stopAt(MARTIN_PLACE, "08:48:48"),
			],
			to: MARTIN_PLACE,
			towards: "Bankstown",
		},
	],
};

type Answer = typeof hornsbyToMartinPlace;
type Leg = Answer["journeys"][number]["legs"][number];
interface TwoLegs {
	legs: [Leg, Leg];
}

/** A copy of the answer to change. Each of its four journeys has two legs. */
const copyAnswer = () =>
	structuredClone(hornsbyToMartinPlace) as Answer & {
		journeys: [TwoLegs, TwoLegs, TwoLegs, TwoLegs];
	};

/** Runs the action against a made-up Trip Planner. */
const findWhen = (answer: () => Response, time = at("09:00:00")) => {
	const request = vi.fn(async (_url: string, _init: RequestInit) => answer());
	vi.stubGlobal("fetch", request);
	vi.stubEnv("TFNSW_API_KEY", "secret");
	const found = convexTest(schema, modules).action(api.journeys.find, {
		at: time,
		from: HORNSBY,
		kind: "arrive-by",
		to: MARTIN_PLACE,
	});
	return { found, request };
};

it("sends everything the phone reads", () => {
	expectTypeOf<SentJourney>().toExtend<Journey>();
});

describe("finding journeys", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("reads trains and Metro, and where they stop", async () => {
		const { found } = findWhen(() => Response.json(hornsbyToMartinPlace));
		expect(await found).toContainEqual(viaChatswood);
	});

	it("goes by clock minutes and walking time when applying journey limits", async () => {
		const { found } = findWhen(() => Response.json(hornsbyToMartinPlace));
		const journeys = await found;
		const departures = (shortestChange: number, longestWalk: number) =>
			journeys
				.filter(({ legs }) =>
					isWithin(legs, { intercity: false, longestWalk, shortestChange })
				)
				.map(({ departs }) => departs);

		// The change at Chatswood is from 8:35:36 to 8:38:06. The walk takes 11 min.
		expect(departures(3, 10)).toEqual([at("08:12:00")]);
		expect(departures(4, 10)).toEqual([]);
		expect(departures(4, 11)).toEqual([at("07:57:06")]);
	});

	it("includes intercity trains", async () => {
		const { found } = findWhen(() => Response.json(hornsbyToMartinPlace));
		const [viaEpping] = await found;
		expect(viaEpping?.legs[0]).toEqual({
			arrives: at("08:31:06"),
			departs: at("08:19:30"),
			from: HORNSBY,
			line: "CCN",
			mode: "intercity",
			platform: "Platform 3",
			// Without the stations it runs through.
			stops: [stopAt(HORNSBY, "08:19:30"), stopAt(EPPING, "08:31:06")],
			to: EPPING,
			towards: "Central via Strathfield",
		});
	});

	it("includes a walk to the last station", async () => {
		const { found } = findWhen(() => Response.json(hornsbyToMartinPlace));
		const viaWynyard = (await found).at(-1);
		expect(viaWynyard).toMatchObject({
			arrives: at("08:50:42"),
			departs: at("07:57:06"),
		});
		expect(viaWynyard?.legs.at(-1)).toEqual({
			arrives: at("08:50:42"),
			departs: at("08:39:42"),
			from: "200080",
			mode: "walk",
			path: expect.arrayContaining([{ lat: -33.865_884, lon: 151.205_746 }]),
			to: MARTIN_PLACE,
		});
	});

	it("leaves out walking the whole way", async () => {
		const [, , , { legs }] = copyAnswer().journeys;
		const walk = { legs: legs.slice(-1) };
		const { found } = findWhen(() => Response.json({ journeys: [walk] }));
		expect(await found).toEqual([]);
	});

	it("leaves out other days, which it gives when there are no trains", async () => {
		const { found } = findWhen(
			() => Response.json(hornsbyToMartinPlace),
			at("09:00:00") + 3 * 24 * 60 * 60_000
		);
		expect(await found).toEqual([]);
	});

	it("leaves out regional trains", async () => {
		const { journeys } = copyAnswer();
		journeys[0].legs[0].transportation.operator = { id: "NSWTTLT", name: "" };
		const { found } = findWhen(() => Response.json({ journeys }));
		expect(await found).toHaveLength(journeys.length - 1);
	});

	it("doesn't mind what's missing from a journey it drops", async () => {
		const [viaEpping, ...others] = copyAnswer().journeys;
		viaEpping.legs[0].transportation.operator = { id: "NSWTTLT", name: "" };
		viaEpping.legs[1].origin.properties = {} as { platformName: string };
		Object.assign(viaEpping.legs[1], { transportation: null });
		const { found } = findWhen(() =>
			Response.json({ journeys: [viaEpping, ...others] })
		);
		expect(await found).toHaveLength(others.length);
	});

	it("asks in Sydney time and keeps the key out of the address", async () => {
		const { found, request } = findWhen(() =>
			Response.json(hornsbyToMartinPlace)
		);
		await found;

		const [url = "", init] = request.mock.lastCall ?? [];
		expect(Object.fromEntries(new URL(url).searchParams)).toMatchObject({
			depArrMacro: "arr",
			itdDate: "20270104",
			itdTime: "0900",
			name_destination: MARTIN_PLACE,
			name_origin: HORNSBY,
		});
		expect(url).not.toContain("secret");
		expect(init?.headers).toEqual({ Authorization: "apikey secret" });
	});

	it("says why when Trip Planner refuses", async () => {
		const { found } = findWhen(() =>
			Response.json({
				systemMessages: [{ text: "origin: stop invalid", type: "error" }],
			})
		);
		await expect(found).rejects.toThrow("origin: stop invalid");
	});

	it("fails when Trip Planner is down", async () => {
		const { found } = findWhen(() => new Response("", { status: 503 }));
		await expect(found).rejects.toThrow("Trip Planner answered 503");
	});

	it("fails when a platform has lost its station, instead of guessing", async () => {
		const changed = copyAnswer();
		Object.assign(changed.journeys[1].legs[0].destination, { parent: {} });
		const { found } = findWhen(() => Response.json(changed));
		await expect(found).rejects.toThrow("parent");
	});

	it.each([
		["none", 0, 0],
		["only the first", 0, 1],
		["no last one", 0, -1],
		["no first one", 1, undefined],
	])(
		"fails when a service's stops don't cover the ride: %s",
		async (_, first, end) => {
			const changed = copyAnswer();
			const [leg] = changed.journeys[1].legs;
			const stops: unknown[] = leg.stopSequence ?? [];
			Object.assign(leg, { stopSequence: stops.slice(first, end) });
			const { found } = findWhen(() => Response.json(changed));
			await expect(found).rejects.toThrow("Stops don't run from");
		}
	);

	it("fails when a service has lost its time, instead of hiding it", async () => {
		const changed = copyAnswer();
		for (const { legs } of changed.journeys) {
			legs[0].origin.departureTimePlanned = "";
		}
		const { found } = findWhen(() => Response.json(changed));
		await expect(found).rejects.toThrow("departureTimePlanned");
	});
});
