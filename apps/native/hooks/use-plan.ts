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
	/** The last one found, which stays until there's another. */
	planned?: Planned;
	retry: () => void;
}

/** Keeps a trip's plan up to date as the trip or the rider's settings change. */
export function usePlan(
	{ from, goal, to, usual }: PlannedTrip,
	run: number
): PlanSearch {
	const settings = useSettings();
	const [attempt, setAttempt] = useState(0);
	const { kind, time } = goal;
	const request = useMemo(
		() => ({
			attempt,
			run,
			settings,
			trip: { from, goal: { kind, time }, to, usual },
		}),
		[attempt, from, kind, run, settings, time, to, usual]
	);
	const [answer, setAnswer] = useState<{
		hasFailed: boolean;
		planned?: Planned;
		request: typeof request;
	} | null>(null);

	useEffect(() => {
		let isWanted = true;
		const search = async () => {
			const { trip } = request;
			try {
				const plan = await planTrip(
					trip,
					request.run,
					request.settings,
					findJourneys
				);
				if (isWanted) {
					const planned = { goal: trip.goal, plan, run: request.run };
					setAnswer({ hasFailed: false, planned, request });
				}
			} catch {
				if (isWanted) {
					setAnswer((last) => ({
						hasFailed: true,
						planned: last?.planned,
						request,
					}));
				}
			}
		};
		search();
		return () => {
			isWanted = false;
		};
	}, [request]);

	const isSearching = answer?.request !== request;
	return {
		hasFailed: !isSearching && answer.hasFailed,
		isSearching,
		planned: answer?.planned,
		retry: () => setAttempt((last) => last + 1),
	};
}
