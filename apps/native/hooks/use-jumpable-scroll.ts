import type { ScrollEventsHandlersHookType } from "@gorhom/bottom-sheet";
import { useScrollEventsHandlersDefault } from "@gorhom/bottom-sheet";
import { makeMutable } from "react-native-reanimated";

/** From a jump until a finger next drags the list. */
const hasJumped = makeMutable<boolean>(false);

/** Call just before scrolling a list that has `JUMPABLE`. */
export const allowJump = () => hasJumped.set(true);

/**
 * Below its full height a sheet holds its list still, so that a drag moves the
 * sheet instead. It does that by undoing every scroll, jumps included. This
 * lets jumps through.
 */
const useJumpableScroll: ScrollEventsHandlersHookType = (list, offset) => {
	const {
		handleOnBeginDrag,
		handleOnEndDrag,
		handleOnMomentumEnd,
		handleOnScroll,
	} = useScrollEventsHandlersDefault(list, offset);

	return {
		handleOnBeginDrag: (event, context) => {
			"worklet";
			hasJumped.set(false);
			handleOnBeginDrag?.(event, context);
		},
		handleOnEndDrag,
		// iOS reports a jump as a scroll that has also finished.
		handleOnMomentumEnd: (event, context) => {
			"worklet";
			if (!hasJumped.get()) {
				handleOnMomentumEnd?.(event, context);
			}
		},
		handleOnScroll: (event, context) => {
			"worklet";
			if (!hasJumped.get()) {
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
