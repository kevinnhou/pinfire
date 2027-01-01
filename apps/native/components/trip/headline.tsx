/** The one thing a screen says, in two short lines. */
import { Text, View } from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeInDown,
	FadeOut,
	LayoutAnimationConfig,
} from "react-native-reanimated";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const APPEAR = FadeIn.duration(260).easing(EASE_OUT);
const ROLL_IN = FadeInDown.duration(280).easing(EASE_OUT);
const DISAPPEAR = FadeOut.duration(110);

const LINE_HEIGHT = 64;
const DIGIT = /(?<digit>\d)/u;
const TYPE = "text-foreground font-body text-[60px] leading-[64px]";
const TRACKING = { letterSpacing: -2.7 };
/** Tight tracking cuts the last letter short without some room after it. */
const LAST = { ...TRACKING, paddingRight: 4 };

/** When only a time changes, the digits that differ roll over by themselves. */
function Line({ text }: { text: string }) {
	const parts = text.split(DIGIT).filter(Boolean);

	return (
		<View className="flex-row" style={{ height: LINE_HEIGHT }}>
			{parts.map((part, index) => (
				<Animated.Text
					className={TYPE}
					entering={DIGIT.test(part) ? ROLL_IN : APPEAR}
					exiting={DISAPPEAR}
					// biome-ignore lint/suspicious/noArrayIndexKey: a digit is its place and its value
					key={`${index} ${part}`}
					// The screen's map and panel need the room, and it's already huge.
					maxFontSizeMultiplier={1}
					numberOfLines={1}
					style={index === parts.length - 1 ? LAST : TRACKING}
				>
					{part}
				</Animated.Text>
			))}
		</View>
	);
}

export function Headline({ lines }: { lines: readonly [string, string] }) {
	const [first, second] = lines;
	return (
		<View
			accessibilityLabel={lines.join(" ")}
			accessibilityLiveRegion="polite"
			accessibilityRole="header"
			accessible
			// The letters have room on their left, which shows at this size.
			className="-ml-1"
		>
			<LayoutAnimationConfig skipEntering>
				<Line text={first} />
				<Line text={second} />
			</LayoutAnimationConfig>
		</View>
	);
}

/** A question at the top of a list. Nothing in it changes. */
export function Question({ lines }: { lines: readonly [string, string] }) {
	return (
		<Text
			accessibilityRole="header"
			className={`${TYPE} -ml-1`}
			maxFontSizeMultiplier={1}
			style={LAST}
		>
			{lines.join("\n")}
		</Text>
	);
}
