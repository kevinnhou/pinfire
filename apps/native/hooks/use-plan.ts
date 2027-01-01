import type { Goal } from "@pinfire/trips/trip";
import { useEffect, useMemo, useState } from "react";

import { findJourneys } from "@/lib/trip/find-journeys";
import type { NoPlan, Plan, PlannedTrip } from "@/lib/trip/plan";
import { planTrip } from "@/lib/trip/plan";
import { useSettings } from "@/stores/settings-store";

/** A plan, with what it was worked out for. */
export interface Planned {
	goal: Goal;
	plan: NoPlan | Plan;
	run: number;
}

export interface PlanSearch {
	hasFailed: boolean;
	isSearching: boolean;
	/** The last one found, which stays until the next search is over. */
	planned?: Planned;
	retry: () => void;
}

const isSameWay = (a: PlannedTrip, b: PlannedTrip) =>
	a.from === b.from && a.to === b.to;

/**
 * Keeps a plan up to date as the trip, the `run` it's for or the rider's
 * settings change. Trains before `earliest` have gone, so it's left out for a
 * train they may be on already.
 */
export function usePlan(
	trip: PlannedTrip | undefined,
	run: number | undefined,
	earliest?: number
): PlanSearch {
	const settings = useSettings();
	const [attempt, setAttempt] = useState(0);
	const request = useMemo(
		() =>
			trip && run !== undefined
				? { attempt, earliest, run, settings, trip }
				: null,
		[attempt, earliest, run, settings, trip]
	);
	const [answer, setAnswer] = useState<{
		hasFailed: boolean;
		planned?: Planned;
		request: NonNullable<typeof request>;
	} | null>(null);

	useEffect(() => {
		if (!request) {
			return;
		}
		let isWanted = true;
		const search = async () => {
			try {
				const plan = await planTrip(
					request.trip,
					request.run,
					request.settings,
					findJourneys,
					request.earliest
				);
				if (isWanted) {
					const { goal } = request.trip;
					setAnswer({
						hasFailed: false,
						planned: { goal, plan, run: request.run },
						request,
					});
				}
			} catch {
				if (isWanted) {
					setAnswer({ hasFailed: true, request });
				}
			}
		};
		search();
		return () => {
			isWanted = false;
		};
	}, [request]);

	const isSearching = request !== null && answer?.request !== request;
	// The last answer stands in for the next, unless it was for another way.
	const last =
		answer && request && isSameWay(answer.request.trip, request.trip)
			? answer
			: null;
	return {
		hasFailed: !isSearching && last?.hasFailed === true,
		isSearching,
		planned: last?.planned,
		retry: () => setAttempt((made) => made + 1),
	};
}
