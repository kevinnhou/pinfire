import type { Trip } from "@pinfire/trips/trip";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { useBackAt } from "@/hooks/use-back-at";
import { planSettings } from "@/lib/settings";
import type { Answer, Outcome, Request } from "@/lib/trip/answer";
import { answerTo, isOutOfDate } from "@/lib/trip/answer";
import { findJourneys } from "@/lib/trip/find-journeys";
import { planTrip } from "@/lib/trip/plan";
import type { Find } from "@/lib/trip/search";
import { SearchError } from "@/lib/trip/search";
import { useSettings } from "@/stores/settings-store";

const lookUp = async (request: Request, find: Find): Promise<Outcome> => {
	const { earliest, run, settings, trip } = request;
	const askedAt = Date.now();
	try {
		const plan = await planTrip(trip, run, settings, find, earliest);
		return {
			askedAt,
			found: { at: Date.now(), plan, run, settings, trip },
			request,
		};
	} catch (error) {
		if (error instanceof SearchError) {
			return { askedAt, failure: error.failure, request };
		}
		// A mistake in the app. All the rider can do is try again, but it should show
		// while it's being worked on.
		console.error(error);
		return { askedAt, failure: "timetable", request };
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
	const backAt = useBackAt();
	if (request && last?.request === request && isOutOfDate(last, backAt)) {
		retry();
	}

	useEffect(() => {
		if (!request) {
			return;
		}
		let isWanted = true;
		// One that's been replaced never hears back, so it goes no further.
		const find: Find = (search) =>
			isWanted ? findJourneys(search) : new Promise(() => undefined);
		const work = async () => {
			const outcome = await lookUp(request, find);
			if (isWanted) {
				setLast((before) => ({ found: before?.found, ...outcome }));
			}
		};
		work();
		return () => {
			isWanted = false;
		};
	}, [request]);

	return { ...answerTo(request, last, now), retry };
}
