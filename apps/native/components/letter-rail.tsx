/**
 * The way around the station list: an arrow to the stations nearby, then a dot
 * for each letter. Slide down the dots to run through them.
 */
import { useBottomSheet } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { useThemeColor } from "heroui-native";
import Navigation from "lucide-react-native/icons/navigation";
import { useMemo, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import type { SharedValue } from "react-native-reanimated";
import Animated, {
	useAnimatedStyle,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import {
	GRABBER_HEIGHT,
	SEARCH_FIELD_CLEARANCE,
	TAB_BAR_CLEARANCE,
} from "@/components/drawer";
import type { CurrentPosition } from "@/lib/current-position";

const ARROW_HEIGHT = 28;
/** Height given to each letter when there's room for all of them. */
const PITCH = 11;
/** The smallest the dots get, so the rail never disappears. */
const SMALLEST = 0.35;
/** Dot sizes as a share of the pitch: under the finger, beside it, the rest. */
const DOT_SHARES = [1.1, 0.8, 0.55];
const BUBBLE_SIZE = 52;

const ARROW_LABELS = {
	denied: "Turn on location in Settings",
	found: "Nearby stations",
	unknown: "Find nearby stations",
};

/** The letter under the finger, if there is one. */
type Active = SharedValue<number | null>;

function Dot({ active, index }: { active: Active; index: number }) {
	const ink = useThemeColor("foreground");
	const muted = useThemeColor("muted");
	const size = PITCH * DOT_SHARES[0];
	const style = useAnimatedStyle(() => {
		const letter = active.get();
		const away = letter === null ? 2 : Math.min(2, Math.abs(index - letter));
		return {
			backgroundColor: away === 0 ? ink : muted,
			opacity: away === 2 ? 0.6 : 1,
			transform: [{ scale: DOT_SHARES[away] / DOT_SHARES[0] }],
		};
	});

	return (
		<View className="items-center justify-center" style={{ height: PITCH }}>
			<Animated.View
				style={[{ borderRadius: size / 2, height: size, width: size }, style]}
			/>
		</View>
	);
}

interface BubbleProps {
	active: Active;
	letters: readonly string[];
	/** How much smaller the dots are than with room for all of them. */
	share: SharedValue<number>;
}

/** The letter beside the finger. All of them are drawn, and slide into view. */
function Bubble({ active, letters, share }: BubbleProps) {
	const bubble = useAnimatedStyle(() => ({
		opacity: active.get() === null ? 0 : 1,
		transform: [{ translateY: (active.get() ?? 0) * PITCH * share.get() }],
	}));
	const strip = useAnimatedStyle(() => ({
		transform: [{ translateY: -(active.get() ?? 0) * BUBBLE_SIZE }],
	}));

	return (
		<Animated.View
			accessibilityElementsHidden
			className="bg-foreground absolute right-10 overflow-hidden rounded-full"
			pointerEvents="none"
			style={[
				{
					height: BUBBLE_SIZE,
					top: (PITCH - BUBBLE_SIZE) / 2,
					width: BUBBLE_SIZE,
				},
				bubble,
			]}
		>
			<Animated.View style={strip}>
				{letters.map((letter) => (
					<View
						className="items-center justify-center"
						key={letter}
						style={{ height: BUBBLE_SIZE }}
					>
						<Text
							className="text-surface font-body text-[26px]"
							maxFontSizeMultiplier={1.2}
						>
							{letter}
						</Text>
					</View>
				))}
			</Animated.View>
		</Animated.View>
	);
}

interface Props {
	/** Above the list, under the grabber. */
	headerHeight: number;
	letters: readonly string[];
	location: CurrentPosition["status"];
	onArrow: () => void;
	/** The letter a finger lifts from, or VoiceOver moves to. */
	onPick: (letter: string) => void;
	/** Each letter a finger passes. */
	onSlide: (letter: string) => void;
}

export function LetterRail({
	headerHeight,
	letters,
	location,
	onArrow,
	onPick,
	onSlide,
}: Props) {
	const { animatedPosition } = useBottomSheet();
	const keyboard = useReanimatedKeyboardAnimation();
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const ink = useThemeColor("foreground");
	const muted = useThemeColor("muted");
	const active: Active = useSharedValue<number | null>(null);
	/** Where VoiceOver is up to. */
	const [spoken, setSpoken] = useState(0);

	// Worked out from the screen, not measured. The drawer's content shrinks while
	// the keyboard is up, which is as soon as Search is picked.
	const drawerHeight = height - insets.top;
	const covered = GRABBER_HEIGHT + headerHeight;
	const dotsHeight = PITCH * letters.length;

	/** What can be seen of the list, above the tab bar or the keyboard. */
	const visible = useDerivedValue(() => {
		// The keyboard's height arrives as a negative offset.
		const below = Math.max(
			TAB_BAR_CLEARANCE,
			SEARCH_FIELD_CLEARANCE - keyboard.height.get()
		);
		return drawerHeight - animatedPosition.get() - covered - below;
	});
	const share = useDerivedValue(() =>
		Math.max(SMALLEST, Math.min(1, (visible.get() - ARROW_HEIGHT) / dotsHeight))
	);
	// Stays centred in what can be seen, and all of it in view, as the drawer moves.
	const follow = useAnimatedStyle(() => {
		const railHeight = ARROW_HEIGHT + dotsHeight * share.get();
		return {
			transform: [
				{ translateY: Math.max(0, (visible.get() - railHeight) / 2) },
			],
		};
	});
	const shrink = useAnimatedStyle(() => ({
		transform: [{ scale: share.get() }],
	}));

	const slide = useMemo(() => {
		const pass = (index: number) => {
			Haptics.selectionAsync();
			onSlide(letters[index]);
		};
		const lift = (index: number) => onPick(letters[index]);
		const track = ({ y }: { y: number }) => {
			"worklet";
			const index = Math.floor(y / PITCH);
			const letter = Math.max(0, Math.min(letters.length - 1, index));
			if (letter !== active.get()) {
				active.set(letter);
				scheduleOnRN(pass, letter);
			}
		};
		// Takes the touch at once, so sliding here never drags the drawer.
		return Gesture.Pan()
			.minDistance(0)
			.shouldCancelWhenOutside(false)
			.onBegin(track)
			.onUpdate(track)
			.onFinalize(() => {
				"worklet";
				const letter = active.get();
				if (letter !== null) {
					active.set(null);
					scheduleOnRN(lift, letter);
				}
			});
	}, [active, letters, onPick, onSlide]);

	return (
		// A little wider than the gap beside the cards, so it's easy to hit. The
		// marks stay centred in the gap.
		<View className="absolute inset-y-0 right-0 w-9" pointerEvents="box-none">
			<Animated.View pointerEvents="box-none" style={follow}>
				<Pressable
					accessibilityLabel={ARROW_LABELS[location]}
					accessibilityRole={location === "denied" ? "link" : "button"}
					className="items-center justify-center pl-2 active:opacity-50"
					hitSlop={{ left: 8, top: 16 }}
					onPress={onArrow}
					style={{ height: ARROW_HEIGHT }}
				>
					<Navigation
						color={location === "found" ? ink : muted}
						fill={location === "found" ? ink : muted}
						opacity={location === "found" ? 1 : 0.6}
						size={15}
						strokeWidth={1.5}
					/>
				</Pressable>
				<View>
					<Bubble active={active} letters={letters} share={share} />
					<GestureDetector gesture={slide}>
						<Animated.View
							accessibilityActions={[
								{ name: "increment" },
								{ name: "decrement" },
							]}
							accessibilityLabel="Jump to letter"
							accessibilityRole="adjustable"
							accessibilityValue={{ text: letters[spoken] }}
							accessible
							className="pl-2"
							onAccessibilityAction={({ nativeEvent }) => {
								const step = nativeEvent.actionName === "increment" ? 1 : -1;
								const next = Math.max(
									0,
									Math.min(letters.length - 1, spoken + step)
								);
								setSpoken(next);
								onPick(letters[next]);
							}}
							style={[{ transformOrigin: "top" }, shrink]}
						>
							{letters.map((letter, index) => (
								<Dot active={active} index={index} key={letter} />
							))}
						</Animated.View>
					</GestureDetector>
				</View>
			</Animated.View>
		</View>
	);
}
