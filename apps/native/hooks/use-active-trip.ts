import type { Trip } from "@pinfire/trips/trip";
import { useMemo } from "react";

import { useMinute } from "@/hooks/use-minute";
import type { PlanSearch } from "@/hooks/use-plan";
import { usePlan } from "@/hooks/use-plan";
import type { TravelTime } from "@/hooks/use-travel-time";
import { useTravelTime } from "@/hooks/use-travel-time";
import { tripOf } from "@/lib/draft";
import type { Position } from "@/lib/stations";
import type { DueTrip } from "@/lib/trips";
import { currentRun, inOrder, shownTrip } from "@/lib/trips";
import { useDraft } from "@/stores/draft-store";
import { usePicked, useTrips } from "@/stores/trips-store";

/** When to leave for a trip, and on which train. */
export interface TripAnswer {
	now: number;
	/** Nothing once the time it's for has passed. */
	run: number | undefined;
	search: PlanSearch;
	travel: TravelTime;
	trip: Trip;
}

export interface ActiveTrip {
	/** For the trip being put together, or else the one on Pulse. */
	answer: TripAnswer | undefined;
	isPlanning: boolean;
	/** The rest of their trips, to switch to. */
	others: DueTrip[];
	/** The trip on Pulse. */
	shown: DueTrip | undefined;
}

/** The trip being put together, once it has both its stations. */
const usePlanning = () => {
	const draft = useDraft((s) => s.draft);
	return useMemo(() => tripOf(draft), [draft]);
};

/** Works out the one trip the app is about right now, whichever tab is open. */
export function useActiveTrip(position: Position | undefined): ActiveTrip {
	const now = useMinute();
	const trips = useTrips((s) => s.trips);
	const picked = usePicked((s) => s.picked);
	const planning = usePlanning();

	const due = inOrder(trips, now);
	const shown = shownTrip(due, picked);
	const trip = planning ?? shown?.trip;
	const run = planning ? currentRun(planning, now) : shown?.run;
	const search = usePlan(trip, run, planning ? now : undefined);
	const plan = search.planned?.plan;
	const travel = useTravelTime(
		trip?.from,
		plan && plan.pick !== "none" ? plan.journey.departs : undefined,
		position
	);

	return {
		answer: trip && { now, run, search, travel, trip },
		isPlanning: planning !== undefined,
		others: due.filter((other) => other !== shown),
		shown,
	};
}
