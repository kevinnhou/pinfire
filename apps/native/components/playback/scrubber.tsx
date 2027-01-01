/** The whole trip as a line to slide along: thin on foot, thick on a train. */

import type { AccessibilityActionEvent } from "react-native";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import Animated, {
	useAnimatedStyle,
	useDerivedValue,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useUniwind } from "uniwind";

import { useHeadline } from "@/hooks/use-headline";
import { lastOf } from "@/lib/last-of";
import type { Headline } from "@/lib/playback/headlines";
import { clamp } from "@/lib/playback/maths";
import { lineColour } from "@/lib/playback/overlay";
import type { Timeline } from "@/lib/playback/timeline";

export const SCRUBBER_HEIGHT = 48;
const THICKNESS = { foot: 3, train: 7 };
const KNOB = 22;
/** Room for the knob to overhang either end. */
const OVERHANG = 8;
const GRAB = { dampingRatio: 1, duration: 260 };

function Bars({ timeline, width }: { timeline: Timeline; width: number }) {
	const { theme } = useUniwind();
	const { phases, trains } = timeline;
	const whole = lastOf(phases).from;
	return phases.slice(0, -1).map((phase) => {
		const isRide = phase.kind === "ride";
		const height = isRide ? THICKNESS.train : THICKNESS.foot;
		const length = ((phase.to - phase.from) / whole) * width;
		return (
			<View
				className="bg-foreground absolute rounded-full"
				key={phase.from}
				style={[
					{
						height,
						left: (phase.from / whole) * width,
						top: (SCRUBBER_HEIGHT - height) / 2,
						width: Math.max(height, length - 2),
					},
					isRide && {
						backgroundColor: lineColour(
							trains[phase.train].ride.line,
							theme === "dark" ? "dark" : "light"
						),
					},
				]}
			/>
		);
	});
}

interface Props {
	headlines: readonly Headline[];
	/** It can't be moved before then. */
	isReady: boolean;
	onGrab: () => void;
	seconds: SharedValue<number>;
	timeline: Timeline;
	width: number;
}

export function Scrubber({
	headlines,
	isReady,
	onGrab,
	seconds,
	timeline,
	width,
}: Props) {
	const inner = width - OVERHANG * 2;
	// The trip is over a little before the playback is.
	const whole = lastOf(timeline.phases).from;
	const grabbed = useSharedValue(0);
	const now = useHeadline(headlines, seconds);

	const reached = useDerivedValue(
		() => clamp(seconds.get() / whole, 0, 1) * inner
	);

	// Shows the bars up to the knob. The window moves one way and the bars the
	// other, as changing its width would lay everything out on every frame.
	const shown = useAnimatedStyle(() => ({
		transform: [{ translateX: reached.get() - inner }],
	}));
	const still = useAnimatedStyle(() => ({
		transform: [{ translateX: inner - reached.get() }],
	}));
	const knob = useAnimatedStyle(() => ({
		transform: [
			{ translateX: reached.get() - KNOB / 2 },
			{ scale: 1 + grabbed.get() * 0.45 },
		],
	}));

	const slideTo = ({ x }: { x: number }) => {
		"worklet";
		// Past the end of the line, it pulls back to show the whole trip.
		seconds.set(clamp(((x - OVERHANG) / inner) * whole, 0, timeline.end));
	};
	const slide = Gesture.Pan()
		.enabled(isReady)
		.minDistance(0)
		.shouldCancelWhenOutside(false)
		.onBegin((event) => {
			grabbed.set(withSpring(1, GRAB));
			scheduleOnRN(onGrab);
			slideTo(event);
		})
		.onUpdate(slideTo)
		.onFinalize(() => {
			grabbed.set(withSpring(0, GRAB));
		});

	/** VoiceOver moves from one thing that happens to the next. */
	const step = ({ nativeEvent }: AccessibilityActionEvent) => {
		if (!isReady) {
			return;
		}
		const by = nativeEvent.actionName === "increment" ? 1 : -1;
		const next = headlines.at(Math.max(0, headlines.indexOf(now) + by));
		onGrab();
		seconds.set(next?.from ?? timeline.end);
	};

	return (
		<GestureDetector gesture={slide}>
			<View
				accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
				accessibilityLabel="Your trip"
				accessibilityRole="adjustable"
				accessibilityState={{ disabled: !isReady }}
				accessibilityValue={{ text: `${now.title}. ${now.body}` }}
				accessible
				onAccessibilityAction={step}
				style={{
					height: SCRUBBER_HEIGHT,
					paddingHorizontal: OVERHANG,
					width,
				}}
			>
				<View className="flex-1">
					<View className="absolute inset-0 opacity-30">
						<Bars timeline={timeline} width={inner} />
					</View>
					<Animated.View
						className="absolute inset-0 overflow-hidden"
						style={shown}
					>
						<Animated.View className="absolute inset-0" style={still}>
							<Bars timeline={timeline} width={inner} />
						</Animated.View>
					</Animated.View>
					<Animated.View
						className="bg-foreground border-surface absolute left-0 rounded-full border-[3px]"
						style={[
							{
								height: KNOB,
								top: (SCRUBBER_HEIGHT - KNOB) / 2,
								width: KNOB,
							},
							knob,
						]}
					/>
				</View>
			</View>
		</GestureDetector>
	);
}
