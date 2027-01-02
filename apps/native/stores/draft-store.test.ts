import { beforeEach, expect, it } from "vitest";

import { CHATSWOOD, HORNSBY, MARTIN_PLACE } from "../lib/trip/fixtures";
import { clearStation, endDraft, pickStation, useStage } from "./draft-store";

beforeEach(endDraft);

it("asks where to, then where from, then there's a trip", () => {
	expect(useStage.getState().name).toBe("idle");
	expect(pickStation(MARTIN_PLACE)).toBe(false);
	expect(useStage.getState()).toMatchObject({
		missing: "from",
		name: "picking",
	});
	expect(pickStation(HORNSBY)).toBe(true);
	expect(useStage.getState()).toMatchObject({
		name: "planning",
		trip: { from: HORNSBY, to: MARTIN_PLACE },
	});
});

it("ignores a second tap on the last station", () => {
	pickStation(MARTIN_PLACE);
	pickStation(HORNSBY);
	expect(pickStation(HORNSBY)).toBe(true);
	expect(useStage.getState()).toMatchObject({
		trip: { from: HORNSBY, to: MARTIN_PLACE },
	});
});

it("ignores a second tap on the first station, now that it asks for the other", () => {
	pickStation(MARTIN_PLACE);
	expect(pickStation(MARTIN_PLACE)).toBe(false);
	expect(useStage.getState()).toMatchObject({
		missing: "from",
		name: "picking",
	});
	pickStation(HORNSBY);
	clearStation("to");
	expect(pickStation(HORNSBY)).toBe(false);
	expect(useStage.getState()).toMatchObject({ missing: "to", name: "picking" });
});

it("asks again for a station they take out", () => {
	pickStation(MARTIN_PLACE);
	pickStation(HORNSBY);
	clearStation("to");
	expect(useStage.getState()).toMatchObject({ missing: "to", name: "picking" });
	expect(pickStation(CHATSWOOD)).toBe(true);
	expect(useStage.getState()).toMatchObject({
		trip: { from: HORNSBY, to: CHATSWOOD },
	});
});
