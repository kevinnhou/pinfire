/** What's happening in a playback, in words, and the time it happens. */
import { useState } from "react";
import { Text, View } from "react-native";
import type { DerivedValue, SharedValue } from "react-native-reanimated";
import Animated, {
	FadeIn,
	FadeOut,
	useAnimatedReaction,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { useAnnounce } from "@/hooks/use-announce";
import { useHeadline } from "@/hooks/use-headline";
import { clockTime, minuteOf } from "@/lib/clock";
import type { Headline } from "@/lib/playback/headlines";
import type { Scene } from "@/lib/playback/scene";

const APPEAR = FadeIn.duration(260).delay(90);
const DISAPPEAR = FadeOut.duration(110);

export function Commentary({
	headlines,
	seconds,
}: {
	headlines: readonly Headline[];
	seconds: SharedValue<number>;
}) {
	const { body, title } = useHeadline(headlines, seconds);
	useAnnounce(title);
	return (
		<View pointerEvents="none">
			<Animated.View
				className="absolute inset-x-0 top-0 gap-1.5"
				entering={APPEAR}
				exiting={DISAPPEAR}
				key={title}
			>
				<Text
					className="text-foreground font-body text-[34px] leading-[39px] tracking-[-1.2px]"
					maxFontSizeMultiplier={1.15}
				>
					{title}
				</Text>
				<Text
					className="text-foreground/70 font-body text-[18px] leading-[25px] tracking-[-0.35px]"
					maxFontSizeMultiplier={1.3}
				>
					{body}
				</Text>
			</Animated.View>
		</View>
	);
}

/** Only draws again when the minute changes. */
export function PlaybackClock({
	leaves,
	scene,
}: {
	/** What it shows at the start. */
	leaves: number;
	scene: DerivedValue<Scene>;
}) {
	const [time, setTime] = useState(leaves);
	useAnimatedReaction(
		() => scene.get().time,
		(next, last) => {
			if (last === null || minuteOf(next) !== minuteOf(last)) {
				scheduleOnRN(setTime, next);
			}
		}
	);
	return (
		<Text
			className="text-foreground font-body text-[26px] tracking-[-0.6px]"
			maxFontSizeMultiplier={1.2}
			style={{ fontVariant: ["tabular-nums"] }}
		>
			{clockTime(time)}
		</Text>
	);
}
