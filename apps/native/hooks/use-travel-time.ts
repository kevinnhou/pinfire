import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { useEffect, useState } from "react";

import { stationOf } from "@/lib/station-index";
import type { Position } from "@/lib/stations";
import type { TravelMode } from "@/modules/travel-time";
import { estimateTravelTime } from "@/modules/travel-time";

interface Request {
	/** When to be there by. */
	arriveAt: number;
	from: Position;
	mode: TravelMode;
	/** TfNSW stop ID. */
	to: string;
}

/**
 * How many minutes the rider takes to get to a station. Nothing until it's known,
 * or without a request.
 */
export function useTravelTime(
	request: Request | undefined
): number | undefined {
	const { arriveAt, from, mode, to } = request ?? {};
	const [estimate, setEstimate] = useState<{
		arriveAt: number;
		minutes: number;
		mode: TravelMode;
		to: string;
	} | null>(null);

	useEffect(() => {
		if (!(arriveAt && from && mode && to)) {
			return;
		}
		let isWanted = true;
		const ask = async () => {
			try {
				const ms = await estimateTravelTime({
					arriveAt,
					from,
					mode,
					to: stationOf(to),
				});
				if (isWanted) {
					setEstimate({
						arriveAt,
						minutes: Math.ceil(ms / MINUTE_MS),
						mode,
						to,
					});
				}
			} catch {
				// No network or no way there. The last one still says more than nothing
				// if it was for the same train, from a little further back.
				if (isWanted) {
					setEstimate((last) => (last?.arriveAt === arriveAt ? last : null));
				}
			}
		};
		ask();
		return () => {
			isWanted = false;
		};
	}, [arriveAt, from, mode, to]);

	return estimate && estimate.mode === mode && estimate.to === to
		? estimate.minutes
		: undefined;
}
