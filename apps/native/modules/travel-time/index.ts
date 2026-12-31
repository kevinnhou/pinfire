import { requireNativeModule } from "expo";

import type { Position } from "@/lib/stations";

export type TravelMode = "drive" | "walk";

interface TravelTimeModule {
	estimate: (
		from: Position,
		to: Position,
		mode: TravelMode,
		arriveAt: number
	) => Promise<number>;
}

const TravelTime = requireNativeModule<TravelTimeModule>("TravelTime");

interface Journey {
	/** When to be there, in epoch milliseconds. Traffic depends on it. */
	arriveAt: number;
	from: Position;
	mode: TravelMode;
	to: Position;
}

/**
 * How long it takes to get somewhere, in milliseconds. Both places are sent to
 * Apple, so the rider's position leaves the phone. Rejects without a network
 * or a route.
 */
export const estimateTravelTime = ({ arriveAt, from, mode, to }: Journey) =>
	TravelTime.estimate(from, to, mode, arriveAt);
