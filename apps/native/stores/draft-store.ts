import { create } from "zustand";

import type { Draft } from "../lib/draft";
import { draftOf, missingStation, newDraft } from "../lib/draft";
import type { SavedTrip } from "../lib/trips";

/** The trip being put together, if there is one. It isn't saved until it's added. */
export const useDraft = create<{ draft: Draft | null }>()(() => ({
	draft: null,
}));

/** Fills in the station that's missing, and says whether that was the last. */
export const pickStation = (id: string): boolean => {
	const { draft } = useDraft.getState();
	const missing = missingStation(draft) ?? "to";
	const next = { ...(draft ?? newDraft(Date.now())), [missing]: id };
	useDraft.setState({ draft: next });
	return missingStation(next) === null;
};

/** Goes back to picking a station. The train they picked went with the old one. */
export const clearStation = (station: "from" | "to") =>
	changeDraft({ [station]: undefined, usual: undefined });

export const changeDraft = (change: Partial<Draft>) =>
	useDraft.setState(({ draft }) => ({
		draft: draft && { ...draft, ...change },
	}));

export const changeTrip = (trip: SavedTrip) =>
	useDraft.setState({ draft: draftOf(trip) });

export const endDraft = () => useDraft.setState({ draft: null });
