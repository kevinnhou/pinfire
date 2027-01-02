/** When to leave, on which train, and when that gets there. */
import { Pressable, Text } from "react-native";
import Animated from "react-native-reanimated";

import { Headline } from "@/components/trip/headline";
import type { TripAnswer } from "@/lib/trip/answer";
import { say } from "@/lib/trip/say";

export function Answer({ answer }: { answer: TripAnswer }) {
	const { current, retry, shown } = answer;
	const { canRetry, headline, words } = say(answer);

	return (
		<Animated.View
			style={{
				// The last answer stays readable while the next is on its way. Most
				// take no time at all, so it waits before it dims.
				opacity: shown && !current ? 0.4 : 1,
				transitionDelay: 120,
				transitionDuration: 150,
				transitionProperty: "opacity",
			}}
		>
			<Headline>{headline}</Headline>
			<Text
				className={`text-foreground/70 font-body mt-1 text-[17px] leading-[23px] tracking-[-0.2px] ${canRetry ? "" : "min-h-[46px]"}`}
				maxFontSizeMultiplier={1.3}
			>
				{words.map(({ isStrong, text }) =>
					isStrong ? (
						<Text className="text-foreground" key={text}>
							{text}
						</Text>
					) : (
						text
					)
				)}
			</Text>
			{canRetry ? (
				<Pressable
					accessibilityRole="button"
					className="min-h-11 justify-center self-start active:opacity-50"
					onPress={retry}
				>
					<Text
						className="text-foreground font-body text-[17px] underline"
						maxFontSizeMultiplier={1.3}
					>
						Try again
					</Text>
				</Pressable>
			) : null}
		</Animated.View>
	);
}
