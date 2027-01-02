import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { useEffect, useState } from "react";

import { stationOf } from "@/lib/station-index";
import type { Position } from "@/lib/stations";
import type { TravelMode } from "@/modules/travel-time";
import { estimateTravelTime } from "@/modules/travel-time";
import { useSettings } from "@/stores/settings-store";

/** Any longer and the rider isn't where this trip starts from. */
const LONGEST_MINUTES = 30;

export interface TravelTime {
	/** The rider's location didn't help, so it's the time from their settings. */
	isGuess: boolean;
	minutes: number;
}

/** How long the rider takes to get to a station, to be there by a moment. */
export function useTravelTime(
	stationId: string | undefined,
	arriveAt: number | undefined,
	position: Position | undefined
): TravelTime {
	const travel = useSettings((s) => s.travel);
	const travelTime = useSettings((s) => s.travelTime);
	const [estimate, setEstimate] = useState<{
		minutes: number;
		mode: TravelMode;
		stationId: string;
	} | null>(null);

	useEffect(() => {
		if (
			travel === "set" ||
			!(position && stationId) ||
			arriveAt === undefined
		) {
			return;
		}
		let isWanted = true;
		const ask = async () => {
			try {
				const ms = await estimateTravelTime({
					arriveAt,
					from: position,
					mode: travel,
					to: stationOf(stationId),
				});
				if (isWanted) {
					const minutes = Math.ceil(ms / MINUTE_MS);
					setEstimate({ minutes, mode: travel, stationId });
				}
			} catch {
				// No network or no way there. The last one was for another time or place.
				if (isWanted) {
					setEstimate(null);
				}
			}
		};
		ask();
		return () => {
			isWanted = false;
		};
	}, [arriveAt, position, stationId, travel]);

	const isUseful =
		estimate !== null &&
		position !== undefined &&
		estimate.mode === travel &&
		estimate.stationId === stationId &&
		estimate.minutes <= LONGEST_MINUTES;
	return isUseful
		? { isGuess: false, minutes: estimate.minutes }
		: { isGuess: travel !== "set", minutes: travelTime };
}
