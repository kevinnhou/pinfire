import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Search } from "./find-journeys";
import { at, HORNSBY, journey, MARTIN_PLACE, ride } from "./fixtures";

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
const answer = (body: unknown) => Response.json(body);

const fetched = vi.fn<typeof fetch>();

const load = async () => {
	vi.resetModules();
	const { failureOf, findJourneys } = await import("./find-journeys");
	return Object.assign(findJourneys, { failureOf });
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

it("fails when the server does, or answers with something else", async () => {
	const find = await load();
	fetched.mockResolvedValueOnce(
		answer({ errorMessage: "Server Error", status: "error" })
	);
	await expect(find(SEARCH)).rejects.toThrow("Server Error");
	fetched.mockResolvedValueOnce(
		answer({ status: "success", value: [{ legs: [] }] })
	);
	await expect(find(SEARCH)).rejects.toThrow();
	const onFoot = { ...journey(ride("08:04", "08:44")), legs: [WALK] };
	fetched.mockResolvedValueOnce(answer({ status: "success", value: [onFoot] }));
	await expect(find(SEARCH)).rejects.toThrow();
});

it("tells the network from what's behind it", async () => {
	const find = await load();
	const reasonWhen = async (respond: () => Promise<Response>) => {
		fetched.mockImplementationOnce(respond);
		return await find(SEARCH).then(() => "none", find.failureOf);
	};
	const offline = () => Promise.reject(new TypeError("Network request failed"));
	expect(await reasonWhen(offline)).toBe("network");
	const refused = { errorMessage: "Server Error", status: "error" };
	expect(await reasonWhen(async () => answer(refused))).toBe("timetable");
	const page = new Response("<html>", { status: 502 });
	expect(await reasonWhen(async () => page)).toBe("timetable");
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
	const search = expect(find(SEARCH)).rejects.toThrow("Couldn't reach");
	await vi.advanceTimersByTimeAsync(15_000);
	await search;
});
