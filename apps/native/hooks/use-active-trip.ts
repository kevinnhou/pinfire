import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";

import { useMinute } from "@/hooks/use-minute";
import { usePlan } from "@/hooks/use-plan";
import { useTravelTime } from "@/hooks/use-travel-time";
import type { Position } from "@/lib/stations";
import type { TripAnswer } from "@/lib/trip/answer";
import { planIn } from "@/lib/trip/answer";
import { leaveFor, travelModeFor } from "@/lib/trip/leave";
import type { DueTrip } from "@/lib/trips";
import { currentRun, inOrder, shownTrip } from "@/lib/trips";
import { useStage } from "@/stores/draft-store";
import { useSettings } from "@/stores/settings-store";
import { noteArrival, usePicked, useTrips } from "@/stores/trips-store";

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
	const settings = useSettings(
		useShallow(({ travel, travelTime }) => ({ travel, travelTime }))
	);

	const due = inOrder(saved, now);
	const shown = shownTrip(due, picked);
	const trip = planned ?? shown?.trip;
	const run = planned ? currentRun(planned.when, now) : shown?.run;
	const earliest = planned ? now : (shown?.trip.since ?? now);
	const answer = usePlan(trip, run, earliest, now);

	const plan = planIn(answer.shown);
	const mode = plan && travelModeFor(plan, settings, now);
	const estimate = useTravelTime(
		trip && mode && position
			? {
					arriveAt: plan.journey.departs,
					from: position,
					mode,
					to: trip.from,
				}
			: undefined
	);

	// Pulse keeps a trip until its train gets there.
	const shownId = planned ? undefined : shown?.trip.id;
	const arrives = planIn(answer.current)?.journey.arrives;
	useEffect(() => {
		if (shownId && run !== undefined && arrives !== undefined) {
			noteArrival(shownId, { arrives, run });
		}
	}, [arrives, run, shownId]);

	return {
		answer: trip && {
			...answer,
			now,
			run,
			toCatch: plan && {
				leave: leaveFor(plan, settings, now, estimate),
				plan,
			},
			trip,
		},
		others: due.filter((other) => other !== shown),
		shown,
	};
}
