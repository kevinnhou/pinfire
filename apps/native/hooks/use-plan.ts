import type { Trip } from "@pinfire/trips/trip";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { AppState } from "react-native";
import { useShallow } from "zustand/react/shallow";

import { planSettings } from "@/lib/settings";
import type { Answer, Found, Outcome, Request } from "@/lib/trip/answer";
import { answerTo } from "@/lib/trip/answer";
import { findJourneys, KEEP_MS } from "@/lib/trip/find-journeys";
import { planTrip } from "@/lib/trip/plan";
import type { Find } from "@/lib/trip/search";
import { SearchError } from "@/lib/trip/search";
import { useSettings } from "@/stores/settings-store";

const findPlan = async (
	{ earliest, run, settings, trip }: Request,
	find: Find
): Promise<Found> => {
	const plan = await planTrip(trip, run, settings, find, earliest);
	return { at: Date.now(), plan, run, settings, trip };
};

/**
 * Keeps a plan up to date as the trip, the `run` it's for or the rider's
 * settings change, and when they come back to one that failed or is old.
 */
export function usePlan(
	trip: Trip | undefined,
	run: number | undefined,
	earliest: number,
	now: number
): Answer & { retry: () => void } {
	const settings = useSettings(useShallow(planSettings));
	const [attempt, setAttempt] = useState(0);
	const request = useMemo<Request | null>(
		() =>
			trip && run !== undefined
				? { attempt, earliest, run, settings, trip }
				: null,
		[attempt, earliest, run, settings, trip]
	);
	const [last, setLast] = useState<Outcome | null>(null);
	const retry = () => setAttempt((made) => made + 1);

	useEffect(() => {
		if (!request) {
			return;
		}
		let isWanted = true;
		// One that's been replaced has no more searches to make.
		const find: Find = (search) =>
			isWanted
				? findJourneys(search)
				: Promise.reject(new Error("This plan has been replaced"));
		const work = async () => {
			try {
				const found = await findPlan(request, find);
				if (isWanted) {
					setLast({ found, request });
				}
			} catch (error) {
				const failure =
					error instanceof SearchError ? error.failure : "timetable";
				if (isWanted) {
					setLast((before) => ({ failure, found: before?.found, request }));
				}
			}
		};
		work();
		return () => {
			isWanted = false;
		};
	}, [request]);

	const answer = answerTo(request, last, now);
	const refresh = useEffectEvent(() => {
		const { failure, shown } = answer;
		if (failure || (shown && Date.now() - shown.at >= KEEP_MS)) {
			retry();
		}
	});
	useEffect(() => {
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				refresh();
			}
		});
		return () => subscription.remove();
	}, []);

	return { ...answer, retry };
}
