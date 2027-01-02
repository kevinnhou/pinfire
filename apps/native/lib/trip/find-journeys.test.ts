import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { at, HORNSBY, journey, MARTIN_PLACE, ride } from "./fixtures";
import type { Search } from "./search";

const SEARCH: Search = {
	at: at("09:00"),
	from: HORNSBY,
	kind: "arrive-by",
	to: MARTIN_PLACE,
};
const FOUND = [journey(ride("08:04", "08:44"))];
const WALK = {
	arrives: at("08:44"),
	departs: at("08:04"),
	from: HORNSBY,
	mode: "walk",
	path: [],
	to: MARTIN_PLACE,
};
const ON_FOOT = { ...FOUND[0], legs: [WALK] };
const answer = (body: unknown) => Response.json(body);

const fetched = vi.fn<typeof fetch>();

const load = async () => {
	vi.resetModules();
	const { findJourneys } = await import("./find-journeys");
	return findJourneys;
};

beforeEach(() => {
	vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
	vi.stubGlobal("fetch", fetched);
	fetched.mockReset();
	fetched.mockImplementation(async () =>
		answer({ status: "success", value: FOUND })
	);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

it("sends the stations and the time, and nothing else", async () => {
	const find = await load();
	expect(await find(SEARCH)).toEqual(FOUND);
	const [[url, request]] = fetched.mock.calls;
	expect(url).toBe("https://example.convex.cloud/api/action");
	expect(JSON.parse(String(request?.body))).toEqual({
		args: SEARCH,
		format: "json",
		path: "journeys:find",
	});
});

it("asks once for the same search, until it's old", async () => {
	vi.useFakeTimers();
	const find = await load();
	await Promise.all([find(SEARCH), find({ ...SEARCH })]);
	expect(fetched).toHaveBeenCalledOnce();
	vi.advanceTimersByTime(11 * 60_000);
	await find(SEARCH);
	expect(fetched).toHaveBeenCalledTimes(2);
});

it("asks again after a failure", async () => {
	const find = await load();
	fetched.mockRejectedValueOnce(new Error("Offline"));
	await expect(find(SEARCH)).rejects.toThrow();
	expect(await find(SEARCH)).toEqual(FOUND);
});

it.each([
	["fails", { errorMessage: "Server Error", status: "error" }],
	["finds no way there", { status: "success", value: [{ legs: [] }] }],
	["has them walk it all", { status: "success", value: [ON_FOOT] }],
	["answers with a page", "<html>"],
])("blames the timetable when the server %s", async (_, body) => {
	const find = await load();
	fetched.mockResolvedValueOnce(answer(body));
	await expect(find(SEARCH)).rejects.toMatchObject({ failure: "timetable" });
});

it("blames the network when the server can't be reached", async () => {
	const find = await load();
	fetched.mockRejectedValueOnce(new TypeError("Network request failed"));
	await expect(find(SEARCH)).rejects.toMatchObject({ failure: "network" });
});

it("gives up on a server that never answers", async () => {
	vi.useFakeTimers();
	const find = await load();
	fetched.mockImplementationOnce(
		(_, request) =>
			new Promise((_resolve, reject) => {
				request?.signal?.addEventListener("abort", () =>
					reject(new Error("Aborted"))
				);
			})
	);
	const search = expect(find(SEARCH)).rejects.toMatchObject({
		failure: "network",
	});
	await vi.advanceTimersByTimeAsync(15_000);
	await search;
});
