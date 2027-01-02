/** The one thing a trip comes down to. */
import { View } from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeInDown,
	FadeOut,
	LayoutAnimationConfig,
} from "react-native-reanimated";

import { useAnnounce } from "@/hooks/use-announce";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const APPEAR = FadeIn.duration(260).easing(EASE_OUT);
const ROLL_IN = FadeInDown.duration(280).easing(EASE_OUT);
const DISAPPEAR = FadeOut.duration(110);

const DIGIT = /(?<digit>\d)/u;
const LINE_HEIGHT = 46;
const TRACKING = { letterSpacing: -1.8 };
/** Tight tracking cuts the last letter short without some room after it. */
const LAST = { ...TRACKING, paddingRight: 4 };

/** When only a time changes, the digits that differ roll over by themselves. */
export function Headline({ children }: { children: string }) {
	useAnnounce(children);
	// A plain space at the end of a part would be cut off.
	const parts = children.replaceAll(" ", "\u00A0").split(DIGIT).filter(Boolean);

	return (
		<View
			accessibilityLabel={children}
			accessibilityRole="header"
			accessible
			// The letters have room on their left, which shows at this size.
			className="-ml-0.5 flex-row"
			style={{ height: LINE_HEIGHT }}
		>
			<LayoutAnimationConfig skipEntering>
				{parts.map((part, index) => (
					<Animated.Text
						className="text-foreground font-body text-[42px] leading-[46px]"
						entering={DIGIT.test(part) ? ROLL_IN : APPEAR}
						exiting={DISAPPEAR}
						// biome-ignore lint/suspicious/noArrayIndexKey: a digit is its place and its value
						key={`${index} ${part}`}
						// The map needs the room, and it's already huge.
						maxFontSizeMultiplier={1}
						numberOfLines={1}
						style={index === parts.length - 1 ? LAST : TRACKING}
					>
						{part}
					</Animated.Text>
				))}
			</LayoutAnimationConfig>
		</View>
	);
}
