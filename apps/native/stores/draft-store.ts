import { create } from "zustand";

import type { Draft, Stage } from "../lib/draft";
import { newDraft, stageOf } from "../lib/draft";
import type { SavedTrip } from "../lib/trips";

/** The trip being put together, if there is one. It isn't saved until it's added. */
export const useStage = create<Stage>()(() => stageOf(null));

const moveTo = (draft: Draft | null) => useStage.setState(stageOf(draft), true);

/**
 * Fills in the station that's missing, and says whether there's now a trip to plan.
 * A second tap on the list does nothing, whether it's asking for the other end by
 * then or on its way off the screen.
 */
export const pickStation = (id: string): boolean => {
	const stage = useStage.getState();
	if (stage.name !== "planning") {
		const draft = stage.name === "idle" ? newDraft(Date.now()) : stage.draft;
		if (id !== draft.from && id !== draft.to) {
			moveTo({ ...draft, [stage.missing]: id });
		}
	}
	return useStage.getState().name === "planning";
};

export const changeDraft = (change: Partial<Draft>) => {
	const stage = useStage.getState();
	if (stage.name !== "idle") {
		moveTo({ ...stage.draft, ...change });
	}
};

/** Goes back to picking a station. The train they picked went with the old one. */
export const clearStation = (station: "from" | "to") =>
	changeDraft({ [station]: undefined, train: undefined });

export const changeTrip = ({ since, ...trip }: SavedTrip) => moveTo(trip);

export const endDraft = () => moveTo(null);
