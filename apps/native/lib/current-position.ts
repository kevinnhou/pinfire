import * as Location from "expo-location";

import type { Position } from "./stations";

export type CurrentPosition =
	| { status: "locating" }
	| { status: "found"; position: Position }
	| { status: "denied" }
	| { status: "unavailable" };

const CACHED_MAX_AGE_MS = 5 * 60_000;
const FRESH_MS = 60_000;
/** About 30 m. A fix this close to the last one isn't worth a redraw. */
const SAME_DEGREES = 0.0003;

export type LocationScope = "search" | "map";

/** One reader for the shared map. Each foreground visit owns its pending work. */
export function createPositionReader(show: (current: CurrentPosition) => void) {
	let scope: LocationScope | undefined;
	let pending: AbortController | undefined;
	let last: { position: Position; fixedAt: number } | undefined;

	const clear = (status: "locating" | "denied" | "unavailable") => {
		last = undefined;
		show({ status });
	};

	const remember = ({ coords, timestamp }: Location.LocationObject) => {
		const position = { lat: coords.latitude, lon: coords.longitude };
		if (
			last &&
			Math.abs(last.position.lat - position.lat) < SAME_DEGREES &&
			Math.abs(last.position.lon - position.lon) < SAME_DEGREES
		) {
			last.fixedAt = timestamp;
			return;
		}
		last = { fixedAt: timestamp, position };
		show({ position, status: "found" });
	};

	const checkPermission = async (visit: LocationScope, signal: AbortSignal) => {
		let permission = await Location.getForegroundPermissionsAsync();
		if (signal.aborted) {
			return false;
		}
		if (permission.status === Location.PermissionStatus.UNDETERMINED) {
			// Allow Once can expire even when the rider returns to another tab.
			clear("locating");
			if (visit !== "search") {
				return false;
			}
			permission = await Location.requestForegroundPermissionsAsync();
			if (signal.aborted) {
				return false;
			}
		}
		if (!permission.granted) {
			clear("denied");
			return false;
		}

		return true;
	};

	const locate = async (signal: AbortSignal) => {
		const cached = await Location.getLastKnownPositionAsync({
			maxAge: CACHED_MAX_AGE_MS,
		});
		if (signal.aborted) {
			return;
		}
		if (cached) {
			remember(cached);
			if (Date.now() - cached.timestamp < FRESH_MS) {
				return;
			}
		}
		const fix = await Location.getCurrentPositionAsync({
			accuracy: Location.Accuracy.Balanced,
		});
		if (!signal.aborted) {
			remember(fix);
		}
	};

	const refresh = async () => {
		// The system prompt itself fires an active event. Coalesce it and retries.
		if (!scope || pending) {
			return;
		}
		const request = new AbortController();
		pending = request;
		try {
			const allowed = await checkPermission(scope, request.signal);
			if (allowed && !request.signal.aborted) {
				await locate(request.signal);
			}
		} catch {
			if (
				!request.signal.aborted &&
				(!last || Date.now() - last.fixedAt > CACHED_MAX_AGE_MS)
			) {
				clear("unavailable");
			}
		} finally {
			if (pending === request) {
				pending = undefined;
			}
		}
	};

	const blur = () => {
		scope = undefined;
		pending?.abort();
		pending = undefined;
	};

	const focus = (visit: LocationScope) => {
		if (scope !== visit) {
			blur();
			scope = visit;
		}
		return refresh();
	};

	return { blur, focus, refresh };
}
