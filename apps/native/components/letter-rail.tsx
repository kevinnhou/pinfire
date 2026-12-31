/**
 * The station list's two orders on one rail: the arrow is nearest first, and a
 * dot goes by name from that letter. Slide down the dots to run through them.
 */
import { useBottomSheet } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { useThemeColor } from "heroui-native";
import { Navigation } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import type { SharedValue } from "react-native-reanimated";
import Animated, {
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { SHEET_MIDDLE_SHARE, TAB_BAR_CLEARANCE } from "@/components/map-sheet";

const ARROW_HEIGHT = 28;
/** Height given to each letter, less on short phones. */
const MAX_PITCH = 11;
const BUBBLE_SIZE = 52;
const ACTIVE_DOT = 11;
const DOT_DIAMETERS = [ACTIVE_DOT, 8, 5];
/** The search field iOS puts on top of the keyboard. */
const SEARCH_FIELD_CLEARANCE = 70;

const clampLetter = (index: number, count: number) => {
	"worklet";
	return Math.max(0, Math.min(count - 1, index));
};

type Selection = SharedValue<number | null>;

/** Scale the selected dot and its neighbours without changing the rail layout. */
function RailDot({
	active,
	index,
	ink,
	muted,
}: {
	active: Selection;
	index: number;
	ink: string;
	muted: string;
}) {
	const style = useAnimatedStyle(() => {
		const selected = active.get();
		const distance =
			selected === null ? 2 : Math.min(2, Math.abs(index - selected));
		return {
			backgroundColor: distance === 0 ? ink : muted,
			opacity: distance > 1 ? 0.6 : 1,
			transform: [{ scale: DOT_DIAMETERS[distance] / ACTIVE_DOT }],
		};
	});

	return (
		<Animated.View
			style={[
				{ width: ACTIVE_DOT, height: ACTIVE_DOT, borderRadius: ACTIVE_DOT / 2 },
				style,
			]}
		/>
	);
}

/** Slide a strip of pre-rendered letters inside the bubble, even when JS is busy. */
function LetterBubble({
	active,
	letters,
	pitch,
}: {
	active: Selection;
	letters: readonly string[];
	pitch: number;
}) {
	const bubble = useAnimatedStyle(() => {
		const selected = active.get();
		return {
			opacity: selected === null ? 0 : 1,
			transform: [{ translateY: (selected ?? 0) * pitch }],
		};
	});
	const strip = useAnimatedStyle(() => ({
		transform: [{ translateY: -(active.get() ?? 0) * BUBBLE_SIZE }],
	}));
	return (
		<Animated.View
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			pointerEvents="none"
			style={[
				{
					position: "absolute",
					right: 40,
					top: (pitch - BUBBLE_SIZE) / 2,
					width: BUBBLE_SIZE,
				},
				bubble,
			]}
		>
			<View
				className="bg-foreground overflow-hidden rounded-full"
				style={{ height: BUBBLE_SIZE }}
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
			</View>
		</Animated.View>
	);
}

export type LocationAction =
	| { kind: "nearest"; selected: boolean; onPress: () => void }
	| { kind: "settings" | "retry"; onPress: () => void };

const ACTION_LABELS = {
	nearest: "Nearest first",
	retry: "Retry location",
	settings: "Turn on location in Settings",
};

interface Props {
	/** The sheet is too low for the rail, which has faded out. */
	isDisabled: boolean;
	/** False while the list can't scroll: only the letter lifted from is picked. */
	isLive: boolean;
	letters: readonly string[];
	locationAction: LocationAction;
	/** A finger has left the dots. */
	onDone: () => void;
	onPick: (index: number) => void;
}

export function LetterRail({
	isDisabled,
	isLive,
	locationAction,
	letters,
	onDone,
	onPick,
}: Props) {
	const { animatedIndex, animatedPosition } = useBottomSheet();
	const keyboard = useReanimatedKeyboardAnimation();
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const ink = useThemeColor("foreground");
	const muted = useThemeColor("muted");
	// The list is laid out as tall as the sheet fully up, whatever height it's at.
	const [fullHeight, setFullHeight] = useState(0);
	const active = useSharedValue<number | null>(null);
	const isNearest =
		locationAction.kind === "nearest" && locationAction.selected;
	/** Where VoiceOver is up to. It has no finger to lift, so no bubble. */
	const [spoken, setSpoken] = useState<number | null>(null);
	useEffect(() => {
		if (isNearest) {
			setSpoken(null);
		}
	}, [isNearest]);

	// Spaced to fit at the middle height, where there's least room.
	const lowered = (height - insets.top) * (1 - SHEET_MIDDLE_SHARE);
	const pitch = Math.min(
		MAX_PITCH,
		(fullHeight - lowered - TAB_BAR_CLEARANCE - ARROW_HEIGHT) / letters.length
	);
	const railHeight = ARROW_HEIGHT + pitch * letters.length;

	// Stays centred in what can be seen, above the tab bar or the keyboard, as
	// the sheet moves. Fades out with the sheet.
	const follow = useAnimatedStyle(() => {
		// The keyboard's height arrives as a negative offset.
		const covered = Math.max(
			TAB_BAR_CLEARANCE,
			SEARCH_FIELD_CLEARANCE - keyboard.height.get()
		);
		const visible = fullHeight - animatedPosition.get() - covered;
		return {
			opacity: Math.min(1, Math.max(0, animatedIndex.get())),
			transform: [{ translateY: Math.max(0, (visible - railHeight) / 2) }],
		};
	});

	const count = letters.length;
	const slide = useMemo(() => {
		const select = (index: number) => {
			Haptics.selectionAsync();
			if (isLive) {
				onPick(index);
			}
		};
		const release = (index: number) => {
			// The sheet can settle mid-touch, so the final letter is always picked.
			onPick(index);
			onDone();
		};
		const track = ({ y }: { y: number }) => {
			"worklet";
			const next = clampLetter(Math.floor(y / pitch), count);
			if (active.get() !== next) {
				active.set(next);
				scheduleOnRN(select, next);
			}
		};
		// Takes the touch at once, so sliding here never drags the sheet.
		return Gesture.Pan()
			.minDistance(0)
			.shouldCancelWhenOutside(false)
			.onBegin(track)
			.onUpdate(track)
			.onFinalize(() => {
				"worklet";
				const selected = active.get();
				if (selected !== null) {
					active.set(null);
					scheduleOnRN(release, selected);
				}
			});
	}, [active, count, isLive, onDone, onPick, pitch]);

	return (
		// A little wider than the gap beside the cards, so it's easy to hit. The
		// marks stay centred in the gap.
		<View
			accessibilityElementsHidden={isDisabled}
			className="absolute inset-y-0 right-0 w-9"
			onLayout={({ nativeEvent }) => setFullHeight(nativeEvent.layout.height)}
			pointerEvents="box-none"
		>
			{pitch > 0 ? (
				<Animated.View
					pointerEvents={isDisabled ? "none" : "box-none"}
					style={follow}
				>
					<Pressable
						accessibilityLabel={ACTION_LABELS[locationAction.kind]}
						accessibilityRole={
							locationAction.kind === "settings" ? "link" : "button"
						}
						accessibilityState={{ selected: isNearest }}
						className="items-center justify-center pl-2 active:opacity-50"
						onPress={locationAction.onPress}
						style={{ height: ARROW_HEIGHT }}
					>
						<Navigation
							color={isNearest ? ink : muted}
							fill={isNearest ? ink : muted}
							opacity={isNearest ? 1 : 0.6}
							size={15}
							strokeWidth={1.5}
						/>
					</Pressable>
					<View>
						<LetterBubble active={active} letters={letters} pitch={pitch} />
						<GestureDetector gesture={slide}>
							<View
								accessibilityActions={[
									{ name: "increment" },
									{ name: "decrement" },
								]}
								accessibilityLabel="Jump to letter"
								accessibilityRole="adjustable"
								accessibilityValue={{ text: letters[spoken ?? 0] }}
								accessible
								className="items-center pl-2"
								onAccessibilityAction={({ nativeEvent }) => {
									const step = nativeEvent.actionName === "increment" ? 1 : -1;
									const next =
										spoken === null ? 0 : clampLetter(spoken + step, count);
									setSpoken(next);
									onPick(next);
								}}
							>
								{letters.map((letter, index) => (
									<View
										className="items-center justify-center"
										key={letter}
										style={{ height: pitch }}
									>
										<RailDot
											active={active}
											index={index}
											ink={ink}
											muted={muted}
										/>
									</View>
								))}
							</View>
						</GestureDetector>
					</View>
				</Animated.View>
			) : null}
		</View>
	);
}
