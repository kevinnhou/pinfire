import type { Trip } from "@pinfire/trips/trip";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useShallow } from "zustand/react/shallow";

import { planSettings } from "@/lib/settings";
import type { Answer, Outcome, Request } from "@/lib/trip/answer";
import { answerTo, planIn } from "@/lib/trip/answer";
import { findJourneys, KEEP_MS } from "@/lib/trip/find-journeys";
import { planTrip } from "@/lib/trip/plan";
import type { Find } from "@/lib/trip/search";
import { SearchError } from "@/lib/trip/search";
import { useSettings } from "@/stores/settings-store";

const lookUp = async (request: Request, find: Find): Promise<Outcome> => {
	const { earliest, run, settings, trip } = request;
	try {
		const plan = await planTrip(trip, run, settings, find, earliest);
		return {
			found: { at: Date.now(), plan, run, settings, trip },
			request,
		};
	} catch (error) {
		const failure = error instanceof SearchError ? error.failure : "timetable";
		return { failure, request };
	}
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
	/** When the rider last left the app, or locked the phone. */
	const leftAt = useRef(0);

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
			const startedAt = Date.now();
			const outcome = await lookUp(request, find);
			if (!isWanted) {
				return;
			}
			setLast((before) => ({ found: before?.found, ...outcome }));
			// iOS cuts a search off while the phone is locked, which says nothing
			// about the network.
			const failed = outcome.failure ?? planIn(outcome.found)?.gap;
			if (failed && leftAt.current >= startedAt) {
				setAttempt((made) => made + 1);
			}
		};
		work();
		return () => {
			isWanted = false;
		};
	}, [request]);

	const answer = answerTo(request, last, now);
	const refresh = useEffectEvent(() => {
		const { failure, gap, shown } = answer;
		const isOld = shown && Date.now() - shown.at >= KEEP_MS;
		if (failure || gap || isOld) {
			retry();
		}
	});
	useEffect(() => {
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				refresh();
			} else {
				leftAt.current = Date.now();
			}
		});
		return () => subscription.remove();
	}, []);

	return { ...answer, retry };
}
