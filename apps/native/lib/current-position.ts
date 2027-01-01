import * as Location from "expo-location";

import type { Position } from "./stations";
import { metresBetween } from "./stations";

export type CurrentPosition =
	| { status: "unknown" }
	| { status: "denied" }
	| { status: "found"; position: Position; fixedAt: number };

/** Any older and the rider may have left. */
const MAX_AGE_MS = 5 * 60_000;
/** Recent enough that asking the GPS again would only cost battery. */
const FRESH_MS = 60_000;
const SAME_PLACE_METRES = 30;

const found = ({
	coords,
	timestamp,
}: Location.LocationObject): CurrentPosition => ({
	fixedAt: timestamp,
	position: { lat: coords.latitude, lon: coords.longitude },
	status: "found",
});

interface Reading {
	/** Whether to prompt if the rider hasn't been asked. */
	canAsk: boolean;
	/** Called with each better answer. */
	show: (position: CurrentPosition) => void;
	signal: AbortSignal;
}

/** Finds the rider once. Rejects if the phone can't get a fix. */
export async function readPosition({ canAsk, show, signal }: Reading) {
	const answer = (position: CurrentPosition) => {
		if (!signal.aborted) {
			show(position);
		}
	};

	let permission = await Location.getForegroundPermissionsAsync();
	if (permission.status === Location.PermissionStatus.UNDETERMINED) {
		// Never asked, or an Allow Once has run out.
		answer({ status: "unknown" });
		if (!canAsk || signal.aborted) {
			return;
		}
		permission = await Location.requestForegroundPermissionsAsync();
	}
	if (signal.aborted) {
		return;
	}
	if (!permission.granted) {
		answer({ status: "denied" });
		return;
	}

	const cached = await Location.getLastKnownPositionAsync({
		maxAge: MAX_AGE_MS,
	});
	if (cached) {
		answer(found(cached));
	}
	const isFresh = cached && Date.now() - cached.timestamp < FRESH_MS;
	if (isFresh || signal.aborted) {
		return;
	}
	answer(
		found(
			await Location.getCurrentPositionAsync({
				accuracy: Location.Accuracy.Balanced,
			})
		)
	);
}

/** Keeps the position of a rider who has barely moved, so nothing is redrawn. */
export const settle = (
	previous: CurrentPosition,
	next: CurrentPosition
): CurrentPosition =>
	previous.status === "found" &&
	next.status === "found" &&
	metresBetween(previous.position, next.position) < SAME_PLACE_METRES
		? { ...next, position: previous.position }
		: next;

/** What still stands when a reading fails: a recent position, and nothing else. */
export const afterFailure = (current: CurrentPosition): CurrentPosition =>
	current.status === "found" && Date.now() - current.fixedAt <= MAX_AGE_MS
		? current
		: { status: "unknown" };
