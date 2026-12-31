import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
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

interface Options {
	/** Whether to prompt for permission. Without it, only an earlier yes counts. */
	askPermission?: boolean;
}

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

const locate = async (
	askPermission: boolean,
	show: (next: CurrentPosition, fixedAt?: number) => void
): Promise<void> => {
	let permission = await Location.getForegroundPermissionsAsync();
	if (permission.status === Location.PermissionStatus.UNDETERMINED) {
		if (!askPermission) {
			return;
		}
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
		show(found(cached), cached.timestamp);
		if (Date.now() - cached.timestamp < FRESH_MS) {
			return;
		}
	}
	const fix = await Location.getCurrentPositionAsync({
		accuracy: Location.Accuracy.Balanced,
	});
	show(found(fix), fix.timestamp);
};

/**
 * One position fix each time the screen is focused or the app returns to it.
 * Never watches the position, so the GPS isn't left running.
 */
export function useCurrentPosition({
	askPermission = false,
}: Options = {}): CurrentPosition {
	const [current, setCurrent] = useState<CurrentPosition>({
		status: "locating",
	});
	/** When the latest fix was taken, including ones too close to redraw for. */
	const fixedAt = useRef(0);

	useFocusEffect(
		useCallback(() => {
			let focused = true;
			let running = false;
			const show = (next: CurrentPosition, takenAt?: number) => {
				// A late answer isn't shown, so it mustn't date what is.
				if (!focused) {
					return;
				}
				if (takenAt) {
					fixedAt.current = takenAt;
				}
				setCurrent((previous) => (isSame(previous, next) ? previous : next));
			};
			const run = async () => {
				// The permission prompt itself fires an "active" event.
				if (running) {
					return;
				}
				running = true;
				try {
					await locate(askPermission, show);
				} catch {
					// Location services off or no signal. A recent fix still stands, but
					// an older one may be from somewhere since left.
					const isRecent = Date.now() - fixedAt.current < CACHED_MAX_AGE_MS;
					if (focused) {
						setCurrent((previous) =>
							previous.status === "found" && isRecent
								? previous
								: { status: "unavailable" }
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
		}, [askPermission])
	);

	return current;
}
