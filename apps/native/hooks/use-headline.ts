import { useState } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { Headline } from "@/lib/playback/headlines";

/** What a playback is saying. Only draws again when that changes. */
export function useHeadline(
	headlines: readonly Headline[],
	seconds: SharedValue<number>
): Headline {
	const [current, setCurrent] = useState(0);
	const starts = headlines.map(({ from }) => from);
	useAnimatedReaction(
		() => starts.findLastIndex((from) => from <= seconds.get()),
		(next, last) => {
			if (next !== last) {
				scheduleOnRN(setCurrent, next);
			}
		}
	);
	return headlines[current];
}
