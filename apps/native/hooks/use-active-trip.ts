import type { Trip } from "@pinfire/trips/trip";
import { useEffect } from "react";

import { useMinute } from "@/hooks/use-minute";
import type { PlanSearch } from "@/hooks/use-plan";
import { usePlan } from "@/hooks/use-plan";
import type { TravelTime } from "@/hooks/use-travel-time";
import { useTravelTime } from "@/hooks/use-travel-time";
import type { Position } from "@/lib/stations";
import type { DueTrip } from "@/lib/trips";
import { currentRun, inOrder, shownTrip } from "@/lib/trips";
import { useStage } from "@/stores/draft-store";
import { noteArrival, usePicked, useTrips } from "@/stores/trips-store";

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
	/** The rest of their trips, to switch to. */
	others: DueTrip[];
	/** The trip on Pulse. */
	shown: DueTrip | undefined;
}

/** Works out the one trip the app is about right now, whichever tab is open. */
export function useActiveTrip(position: Position | undefined): ActiveTrip {
	const now = useMinute();
	const saved = useTrips();
	const picked = usePicked((s) => s.picked);
	const planned = useStage((stage) =>
		stage.name === "planning" ? stage.trip : undefined
	);

	const due = inOrder(saved, now);
	const shown = shownTrip(due, picked);
	const trip = planned ?? shown?.trip;
	const run = planned ? currentRun(planned.when, now) : shown?.run;
	const search = usePlan(trip, run, planned ? now : shown?.trip.since);
	const plan = search.planned?.plan;
	const arrives =
		plan && plan.pick !== "none" && !search.isSearching
			? plan.journey.arrives
			: undefined;
	const shownId = planned ? undefined : shown?.trip.id;
	useEffect(() => {
		if (shownId && run !== undefined && arrives !== undefined) {
			noteArrival(shownId, { arrives, run });
		}
	}, [arrives, run, shownId]);
	const travel = useTravelTime(
		trip?.from,
		plan && plan.pick !== "none" ? plan.journey.departs : undefined,
		position
	);

	return {
		answer: trip && { now, run, search, travel, trip },
		others: due.filter((other) => other !== shown),
		shown,
	};
}
