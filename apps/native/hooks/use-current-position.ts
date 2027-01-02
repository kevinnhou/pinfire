import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { CurrentPosition } from "@/lib/current-position";
import { afterFailure, readPosition, settle } from "@/lib/current-position";

/**
 * Where the rider is, read once each time the app comes back, `canAsk`
 * changes or `refresh` is called. It never watches the position itself; the
 * map's dot for the rider gets its own live updates while it shows.
 *
 * Calling `refresh` is the rider asking for it, so it can always prompt.
 */
export function useCurrentPosition({ canAsk }: { canAsk: boolean }) {
	const [current, setCurrent] = useState<CurrentPosition>({
		status: "unknown",
	});
	const reading = useRef<AbortController | null>(null);

	const read = useCallback(async (isPromptable: boolean) => {
		// The permission prompt itself fires an "active" event.
		if (reading.current) {
			return;
		}
		const show = (next: CurrentPosition) =>
			setCurrent((previous) => settle(previous, next));
		const controller = new AbortController();
		const { signal } = controller;
		reading.current = controller;
		try {
			await readPosition({ canAsk: isPromptable, show, signal });
		} catch {
			if (!signal.aborted) {
				setCurrent(afterFailure);
			}
		}
		if (!signal.aborted) {
			reading.current = null;
		}
	}, []);

	useEffect(() => {
		read(canAsk);
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				read(canAsk);
			}
		});
		return () => {
			subscription.remove();
			reading.current?.abort();
			reading.current = null;
		};
	}, [canAsk, read]);

	return { current, refresh: () => read(true) };
}
