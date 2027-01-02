/** The one drawer over the map. Only what's in it changes from tab to tab. */
import BottomSheet from "@gorhom/bottom-sheet";
import { useThemeColor } from "heroui-native";
import type { ReactNode, RefObject } from "react";
import { createContext, use, useEffect } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Mostly map, with the top of the drawer's content still in view. */
const LOW_PERCENT = 38;
const SNAP_POINTS = [`${LOW_PERCENT}%`, "55%", "100%"];
/** The least of the screen an open drawer covers. */
export const DRAWER_LOW_SHARE = LOW_PERCENT / 100;
export const DRAWER_LOW = 0;
export const DRAWER_MIDDLE = 1;
export const DRAWER_FULL = 2;
/** The grabber and the space around it, above everything else. */
export const GRABBER_HEIGHT = 20;
export const DRAWER_HEADER_HEIGHT = 56;
/** Room to scroll the last row clear of the floating tab bar. */
export const TAB_BAR_CLEARANCE = 90;
/** The search field iOS puts on top of the keyboard. */
export const SEARCH_FIELD_CLEARANCE = 70;

/** Moves the drawer from a screen that isn't in it. */
export const DrawerControl =
	createContext<RefObject<BottomSheet | null> | null>(null);

export const useDrawer = () => {
	const drawer = use(DrawerControl);
	if (!drawer) {
		throw new Error("useDrawer needs the drawer's screen around it");
	}
	return drawer;
};

const Header = createContext<ReactNode>(null);

/** The part that stays put as the content scrolls. Dragging it moves the drawer. */
function Handle() {
	return (
		<>
			<View
				className="items-center justify-center"
				style={{ height: GRABBER_HEIGHT }}
			>
				<View className="bg-separator h-1 w-9 rounded-full" />
			</View>
			{use(Header)}
		</>
	);
}

interface Props {
	children: ReactNode;
	header?: ReactNode;
	ref: RefObject<BottomSheet | null>;
	/**
	 * Where it belongs, or nothing when it's put away. It goes there when this
	 * changes, and the rider can drag it from there.
	 */
	rest: typeof DRAWER_FULL | typeof DRAWER_LOW | null;
}

export function Drawer({ children, header, ref, rest }: Props) {
	const insets = useSafeAreaInsets();
	const surface = useThemeColor("surface");

	useEffect(() => {
		if (rest === null) {
			ref.current?.close();
		} else {
			ref.current?.snapToIndex(rest);
		}
	}, [ref, rest]);

	return (
		<Header value={header}>
			<View
				// Out of sight isn't out of VoiceOver's reach.
				accessibilityElementsHidden={rest === null}
				className="absolute inset-0"
				importantForAccessibility={
					rest === null ? "no-hide-descendants" : "auto"
				}
				pointerEvents="box-none"
			>
				<BottomSheet
					// The library makes the drawer one element, which hides its contents
					// from VoiceOver.
					accessible={false}
					animateOnMount={false}
					backgroundStyle={{ backgroundColor: surface, borderRadius: 28 }}
					enableDynamicSizing={false}
					handleComponent={Handle}
					index={DRAWER_LOW}
					keyboardBehavior="extend"
					keyboardBlurBehavior="restore"
					ref={ref}
					snapPoints={SNAP_POINTS}
					style={{
						borderRadius: 28,
						boxShadow: "0 -2px 16px rgba(0, 0, 0, 0.12)",
						marginHorizontal: 6,
					}}
					topInset={insets.top}
				>
					{children}
				</BottomSheet>
			</View>
		</Header>
	);
}

/** A title, with what goes across from it. */
export function DrawerHeader({ children }: { children: ReactNode }) {
	return (
		<View
			className="flex-row items-center justify-between gap-2 pr-2 pl-5"
			style={{ height: DRAWER_HEADER_HEIGHT }}
		>
			{children}
		</View>
	);
}

export function DrawerTitle({ children }: { children: string }) {
	return (
		<Text
			accessibilityRole="header"
			className="text-foreground font-body shrink text-[28px] leading-[34px] tracking-[-0.7px]"
			maxFontSizeMultiplier={1.2}
			numberOfLines={1}
		>
			{children}
		</Text>
	);
}
