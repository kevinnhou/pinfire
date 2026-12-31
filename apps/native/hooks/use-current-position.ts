import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

import type { Position } from "@/lib/stations";

export type CurrentPosition =
	| { status: "locating" }
	| { status: "found"; position: Position }
	| { status: "denied" }
	| { status: "unavailable" };

/** Old enough to reuse for an instant first answer. */
const CACHED_MAX_AGE_MS = 5 * 60_000;
/** Recent enough that asking the GPS again would only cost battery. */
const FRESH_MS = 60_000;

const found = ({ coords }: Location.LocationObject): CurrentPosition => ({
	position: { lat: coords.latitude, lon: coords.longitude },
	status: "found",
});

/** About 30 m. A fix this close to the last one isn't worth a redraw. */
const SAME_DEGREES = 0.0003;

const isSame = (a: CurrentPosition, b: CurrentPosition): boolean =>
	a.status === "found" && b.status === "found"
		? Math.abs(a.position.lat - b.position.lat) < SAME_DEGREES &&
			Math.abs(a.position.lon - b.position.lon) < SAME_DEGREES
		: a.status === b.status;

const locate = async (show: (next: CurrentPosition) => void): Promise<void> => {
	let permission = await Location.getForegroundPermissionsAsync();
	if (permission.status === Location.PermissionStatus.UNDETERMINED) {
		permission = await Location.requestForegroundPermissionsAsync();
	}
	if (!permission.granted) {
		show({ status: "denied" });
		return;
	}

	const cached = await Location.getLastKnownPositionAsync({
		maxAge: CACHED_MAX_AGE_MS,
	});
	if (cached) {
		show(found(cached));
		if (Date.now() - cached.timestamp < FRESH_MS) {
			return;
		}
	}
	show(
		found(
			await Location.getCurrentPositionAsync({
				accuracy: Location.Accuracy.Balanced,
			})
		)
	);
};

/**
 * One position fix each time the screen is focused or the app returns to it.
 * Never watches the position, so the GPS isn't left running.
 */
export function useCurrentPosition(): CurrentPosition {
	const [current, setCurrent] = useState<CurrentPosition>({
		status: "locating",
	});

	useFocusEffect(
		useCallback(() => {
			let focused = true;
			let running = false;
			const show = (next: CurrentPosition) => {
				if (focused) {
					setCurrent((previous) => (isSame(previous, next) ? previous : next));
				}
			};
			const run = async () => {
				// The permission prompt itself fires an "active" event.
				if (running) {
					return;
				}
				running = true;
				try {
					await locate(show);
				} catch {
					// Location services off or no signal: keep any earlier fix.
					if (focused) {
						setCurrent((previous) =>
							previous.status === "found" ? previous : { status: "unavailable" }
						);
					}
				} finally {
					running = false;
				}
			};

			run();
			const subscription = AppState.addEventListener("change", (state) => {
				if (state === "active") {
					run();
				}
			});

			return () => {
				focused = false;
				subscription.remove();
			};
		}, [])
	);

	return current;
}
