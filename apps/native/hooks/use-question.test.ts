import { beforeEach, expect, it } from "vitest";

import { runHook, settled } from "@/lib/hook-fixtures";
import { HORNSBY, MARTIN_PLACE } from "@/lib/trip/fixtures";
import { clearStation, endDraft, pickStation } from "@/stores/draft-store";
import { useQuestion } from "./use-question";

beforeEach(endDraft);

it("counts each time the rider is asked for a station", async () => {
	const question = await runHook(useQuestion, undefined);
	expect(question.latest()).toMatchObject({ count: 0, step: "to" });
	await settled(() => pickStation(MARTIN_PLACE));
	expect(question.latest()).toMatchObject({ count: 1, step: "from" });
	// It's on its way off the screen, so it stays as it was.
	await settled(() => pickStation(HORNSBY));
	expect(question.latest()).toMatchObject({ count: 1, step: "from" });
	// The same one again is a new question, so its list starts from the top.
	await settled(() => clearStation("from"));
	expect(question.latest()).toMatchObject({ count: 2, step: "from" });
	await settled(endDraft);
	expect(question.latest()).toMatchObject({ count: 3, step: "to" });
});
