/**
 * The station list's two orders on one rail: the arrow is nearest first, and a
 * dot goes by name from that letter. Slide down the dots to run through them.
 */
import { useBottomSheet } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { useThemeColor } from "heroui-native";
import { Navigation } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SHEET_MIDDLE_SHARE, TAB_BAR_CLEARANCE } from "@/components/map-sheet";

const ARROW_HEIGHT = 28;
/** Height given to each letter, less on short phones. */
const MAX_PITCH = 11;
const BUBBLE_SIZE = 52;
/** The search field iOS puts on top of the keyboard. */
const SEARCH_FIELD_CLEARANCE = 70;

/** The dot under the finger is biggest, and its neighbours swell a little. */
const dotStyle = (distance: number): string => {
	if (distance === 0) {
		return "size-[11px] bg-foreground";
	}
	return distance === 1 ? "size-2 bg-muted" : "size-[5px] bg-muted/60";
};

interface Props {
	/** The sheet is too low for the rail, which has faded out. */
	isDisabled: boolean;
	/** False while the list can't scroll: a pick then waits for the finger to lift. */
	isLive: boolean;
	/** Location isn't allowed, so the arrow leads to Settings. */
	isLocationOff: boolean;
	isNearest: boolean;
	letters: readonly string[];
	/** A finger has left the dots. */
	onDone: () => void;
	onNearest: () => void;
	onPick: (index: number) => void;
}

export function LetterRail({
	isDisabled,
	isLive,
	isLocationOff,
	isNearest,
	letters,
	onDone,
	onNearest,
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
	const [active, setActive] = useState<number | null>(null);
	const last = useRef<number | null>(null);
	/** Where VoiceOver is up to. It has no finger to lift, so no bubble. */
	const [spoken, setSpoken] = useState<number | null>(null);
	const clamp = useCallback(
		(index: number) => Math.max(0, Math.min(letters.length - 1, index)),
		[letters.length]
	);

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

	const pick = useCallback(
		(index: number) => {
			const next = clamp(index);
			if (next !== last.current) {
				last.current = next;
				setActive(next);
				Haptics.selectionAsync();
				if (isLive) {
					onPick(next);
				}
			}
		},
		[clamp, isLive, onPick]
	);

	const release = useCallback(() => {
		if (!isLive && last.current !== null) {
			onPick(last.current);
		}
		last.current = null;
		setActive(null);
		onDone();
	}, [isLive, onDone, onPick]);

	// Takes the touch at once, so sliding here never drags the sheet.
	const slide = useMemo(
		() =>
			Gesture.Pan()
				.minDistance(0)
				.shouldCancelWhenOutside(false)
				.runOnJS(true)
				.onBegin(({ y }) => pick(Math.floor(y / pitch)))
				.onUpdate(({ y }) => pick(Math.floor(y / pitch)))
				.onFinalize(release),
		[pick, pitch, release]
	);

	return (
		// A little wider than the gap beside the cards, so it's easy to hit. The
		// marks stay centred in the gap.
		<View
			accessibilityElementsHidden={isDisabled}
			className="absolute inset-y-0 right-0 w-9"
			onLayout={({ nativeEvent }) => setFullHeight(nativeEvent.layout.height)}
			pointerEvents="box-none"
		>
			{fullHeight > 0 ? (
				<Animated.View
					pointerEvents={isDisabled ? "none" : "box-none"}
					style={follow}
				>
					<Pressable
						accessibilityLabel={
							isLocationOff ? "Turn on location in Settings" : "Nearest first"
						}
						accessibilityRole={isLocationOff ? "link" : "button"}
						accessibilityState={{ selected: isNearest }}
						className="items-center justify-center pl-2 active:opacity-50"
						onPress={() => {
							setSpoken(null);
							onNearest();
						}}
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
						{active === null ? null : (
							<View
								className="bg-foreground absolute right-10 items-center justify-center rounded-full"
								pointerEvents="none"
								style={{
									height: BUBBLE_SIZE,
									top: active * pitch + (pitch - BUBBLE_SIZE) / 2,
									width: BUBBLE_SIZE,
								}}
							>
								<Text
									className="text-surface font-body text-[26px]"
									maxFontSizeMultiplier={1.2}
								>
									{letters[active]}
								</Text>
							</View>
						)}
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
									const next = spoken === null ? 0 : clamp(spoken + step);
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
										<View
											className={`rounded-full ${dotStyle(active === null ? 2 : Math.abs(index - active))}`}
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
