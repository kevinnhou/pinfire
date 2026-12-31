import { useIsFocused } from "expo-router";
import { useLayoutEffect, useState } from "react";
import { AppState } from "react-native";

import type { CurrentPosition, LocationScope } from "@/lib/current-position";
import { createPositionReader } from "@/lib/current-position";

/** Take one fix on focus or foregrounding, without leaving GPS running. */
export function useCurrentPosition(scope: LocationScope) {
	const [current, setCurrent] = useState<CurrentPosition>({
		status: "locating",
	});
	const [reader] = useState(() => createPositionReader(setCurrent));
	const focused = useIsFocused();

	// Invalidate pending lookups in the commit that switches tabs.
	useLayoutEffect(() => {
		if (!focused) {
			return;
		}
		if (AppState.currentState !== "background") {
			reader.focus(scope);
		}
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "background") {
				reader.blur();
			} else if (state === "active") {
				reader.focus(scope);
			}
		});
		return () => {
			reader.blur();
			subscription.remove();
		};
	}, [focused, reader, scope]);

	return { current, refresh: reader.refresh };
}
