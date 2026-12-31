import type { ScrollEventsHandlersHookType } from "@gorhom/bottom-sheet";
import {
	SHEET_STATE,
	useBottomSheetInternal,
	useScrollEventsHandlersDefault,
} from "@gorhom/bottom-sheet";
import { useEffect } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { runOnUISync } from "react-native-worklets";

/**
 * The mounted list's hold on a jump, and the sheet's state to judge one by. A
 * list that mounts later starts clear, whatever the last one did.
 */
let mounted: {
	held: SharedValue<number | null>;
	sheetState: SharedValue<number>;
} | null = null;

/** Held until the list reports where a jump landed. */
const AWAITING_OFFSET = Number.NEGATIVE_INFINITY;

/**
 * Decided on the UI thread, where the sheet hands over and clears what's held.
 * Only a locked sheet needs a hold, and an offset already held stays until a
 * scroll replaces it: iOS sends no event for a jump to where the list is.
 */
const arm = (
	held: SharedValue<number | null>,
	sheetState: SharedValue<number>
) => {
	"worklet";
	if (held.get() === null && sheetState.get() < SHEET_STATE.EXTENDED) {
		held.set(AWAITING_OFFSET);
	}
};

/**
 * Call just before scrolling a list that has `JUMPABLE`. It finishes first, so
 * the scroll it lets through can't arrive before it.
 */
export const allowJump = () => {
	if (mounted) {
		runOnUISync(arm, mounted.held, mounted.sheetState);
	}
};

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
		const hold = { held, sheetState: animatedSheetState };
		mounted = hold;
		return () => {
			if (mounted === hold) {
				mounted = null;
			}
		};
	}, [held, animatedSheetState]);

	// The sheet missed the jump, so it doesn't know where the list is.
	useAnimatedReaction(
		() => animatedSheetState.get() >= SHEET_STATE.EXTENDED,
		(canScroll) => {
			const y = held.get();
			if (!canScroll || y === null) {
				return;
			}
			held.set(null);
			if (y !== AWAITING_OFFSET) {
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
