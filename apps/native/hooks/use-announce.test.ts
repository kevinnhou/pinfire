import { beforeEach, expect, it, vi } from "vitest";

import { runHook, settled } from "@/lib/hook-fixtures";
import { useAnnounce } from "./use-announce";

const { announce } = vi.hoisted(() => ({ announce: vi.fn() }));
vi.mock("react-native", () => ({
	AccessibilityInfo: { announceForAccessibilityWithOptions: announce },
}));

const start = () =>
	runHook(({ text }) => useAnnounce(text), { text: "Leave by 7:48" });
const wait = (ms: number) => settled(() => vi.advanceTimersByTime(ms));
const said = () => announce.mock.calls.map(([text]) => text);

beforeEach(() => {
	announce.mockReset();
	vi.useFakeTimers();
	return () => vi.useRealTimers();
});

it("says what changes, but not what was there to begin with", async () => {
	const { render } = await start();
	await wait(1000);
	expect(said()).toEqual([]);
	await render({ text: "Leave now" });
	await wait(1000);
	expect(said()).toEqual(["Leave now"]);
});

it("doesn't say what's only passing through", async () => {
	const { render } = await start();
	await render({ text: "Finding trains" });
	await wait(300);
	await render({ text: "Leave by 8:03" });
	await wait(1000);
	expect(said()).toEqual(["Leave by 8:03"]);
	// Back where it was before anyone heard otherwise.
	await render({ text: "Finding trains" });
	await wait(300);
	await render({ text: "Leave by 8:03" });
	await wait(1000);
	expect(said()).toEqual(["Leave by 8:03"]);
});
