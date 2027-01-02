import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { useEffect, useMemo, useState } from "react";

import { useBackAt } from "@/hooks/use-back-at";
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
 * or without a request. It's asked again each time the rider is back.
 */
export function useTravelTime(
	request: Request | undefined
): number | undefined {
	const { arriveAt, from, mode, to } = request ?? {};
	const backAt = useBackAt();
	const asked = useMemo(
		() =>
			arriveAt && from && mode && to
				? { arriveAt, backAt, from, mode, to }
				: null,
		[arriveAt, backAt, from, mode, to]
	);
	const [estimate, setEstimate] = useState<
		(Request & { minutes: number }) | null
	>(null);

	useEffect(() => {
		if (!asked) {
			return;
		}
		let isWanted = true;
		const ask = async () => {
			try {
				const ms = await estimateTravelTime({
					...asked,
					to: stationOf(asked.to),
				});
				if (isWanted) {
					setEstimate({ ...asked, minutes: Math.ceil(ms / MINUTE_MS) });
				}
			} catch {
				// No network or no way there. The last one still says more than nothing
				// if it was for the same train, from a little further back.
				if (isWanted) {
					setEstimate((last) =>
						last?.arriveAt === asked.arriveAt ? last : null
					);
				}
			}
		};
		ask();
		return () => {
			isWanted = false;
		};
	}, [asked]);

	return estimate && estimate.mode === mode && estimate.to === to
		? estimate.minutes
		: undefined;
}
