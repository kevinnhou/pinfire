import type { ScrollEventsHandlersHookType } from "@gorhom/bottom-sheet";
import {
	SHEET_STATE,
	useBottomSheetInternal,
	useScrollEventsHandlersDefault,
} from "@gorhom/bottom-sheet";
import { useEffect } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useAnimatedReaction, useSharedValue } from "react-native-reanimated";

/**
 * Where the mounted list holds a jump, if it has jumped since a finger last
 * dragged it. A list that mounts later starts clear, whatever the last one did.
 */
let mounted: SharedValue<number | null> | null = null;

/** Call just before scrolling a list that has `JUMPABLE`. */
export const allowJump = () => mounted?.set(Number.NEGATIVE_INFINITY);

/**
 * Below its full height a sheet holds its list still, so that a drag moves the
 * sheet instead. It does that by undoing every scroll, jumps included. This
 * lets a jump through while the sheet is lower, then tells the sheet where the
 * list ended up once it can scroll.
 */
const useJumpableScroll: ScrollEventsHandlersHookType = (list, offset) => {
	const {
		handleOnBeginDrag,
		handleOnEndDrag,
		handleOnMomentumEnd,
		handleOnScroll,
	} = useScrollEventsHandlersDefault(list, offset);
	const { animatedScrollableState, animatedSheetState } =
		useBottomSheetInternal();
	/**
	 * Null when there's no jump to hold. After a jump, minus infinity until the
	 * list reports where it landed.
	 */
	const held = useSharedValue<number | null>(null);

	useEffect(() => {
		mounted = held;
		return () => {
			if (mounted === held) {
				mounted = null;
			}
		};
	}, [held]);

	// The sheet missed the jump, so it doesn't know where the list is.
	useAnimatedReaction(
		() => animatedSheetState.get() >= SHEET_STATE.EXTENDED,
		(canScroll) => {
			const y = held.get();
			if (!canScroll || y === null) {
				return;
			}
			held.set(null);
			if (y !== Number.NEGATIVE_INFINITY) {
				offset.set(y);
				animatedScrollableState.set((state) => ({
					...state,
					contentOffsetY: y,
				}));
			}
		}
	);

	/** Whether a jump should go through, noting where it landed. */
	const lets = (y: number) => {
		"worklet";
		if (held.get() === null) {
			return false;
		}
		if (animatedSheetState.get() >= SHEET_STATE.EXTENDED) {
			held.set(null);
			return false;
		}
		held.set(y);
		return true;
	};

	return {
		handleOnBeginDrag: (event, context) => {
			"worklet";
			held.set(null);
			handleOnBeginDrag?.(event, context);
		},
		handleOnEndDrag,
		// iOS reports a jump as a scroll that has also finished.
		handleOnMomentumEnd: (event, context) => {
			"worklet";
			if (!lets(event.contentOffset.y)) {
				handleOnMomentumEnd?.(event, context);
			}
		},
		handleOnScroll: (event, context) => {
			"worklet";
			if (!lets(event.contentOffset.y)) {
				handleOnScroll?.(event, context);
			}
		},
	};
};

/**
 * Props for a sheet's list. Spread them, as React Compiler skips a component
 * that names a hook without calling it.
 */
export const JUMPABLE = {
	scrollEventsHandlersHook: useJumpableScroll,
	// A low sheet keeps its list at full height, so the bottom of it is off the
	// screen. iOS would stop a jump there, with the last letter out of sight.
	scrollToOverflowEnabled: true,
};
