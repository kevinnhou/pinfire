/** A single map behind the native tabs, with a draggable sheet in each tab. */
import BottomSheet from "@gorhom/bottom-sheet";
import { useIsFocused, usePathname } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { ReactNode, Ref } from "react";
import { createContext, use, useCallback, useEffect, useMemo } from "react";
import type { ViewProps } from "react-native";
import { Text, useWindowDimensions, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, {
	useAnimatedProps,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RailMap } from "@/components/rail-map";
import { useCurrentPosition } from "@/hooks/use-current-position";

/** Mostly map, with the top of the sheet's content still in view. */
const LOW_PERCENT = 38;
const MIDDLE_PERCENT = 55;
const SNAP_POINTS = [`${LOW_PERCENT}%`, `${MIDDLE_PERCENT}%`, "100%"];
/** The least of the screen a sheet covers. */
export const SHEET_LOW_SHARE = LOW_PERCENT / 100;
export const SHEET_MIDDLE = 1;
export const SHEET_FULL = 2;
/** The grabber and the space around it, above a sheet's content. */
export const SHEET_HANDLE_HEIGHT = 20;
/** Room to scroll the last row clear of the floating tab bar. */
export const TAB_BAR_CLEARANCE = 90;

const SheetTop = createContext<SharedValue<number> | undefined>(undefined);
const TabLocation = createContext<ReturnType<typeof useCurrentPosition> | null>(
	null
);

export function useTabLocation() {
	const location = use(TabLocation);
	if (!location) {
		throw new Error("useTabLocation requires MapTabs");
	}
	return location;
}

export function MapTabs({ children }: { children: ReactNode }) {
	const insets = useSafeAreaInsets();
	const { height } = useWindowDimensions();
	// Only Search asks for permission. The map just uses it once it's given.
	const location = useCurrentPosition({ canAsk: usePathname() === "/search" });
	const position =
		location.current.status === "found" ? location.current.position : undefined;

	// Keep the camera padding fixed as sheets move or switch.
	const mapPadding = useMemo(
		() => ({
			bottom: ((height - insets.top) * LOW_PERCENT) / 100,
			left: 0,
			right: 0,
			top: insets.top,
		}),
		[height, insets.top]
	);

	// A transparent native tab still intercepts touches. On iOS a negative
	// hitSlop shrinks its touch area, leaving the map above the sheet interactive.
	const sheetTop = useSharedValue(0);
	const touchArea = useAnimatedProps<ViewProps>(() => ({
		hitSlop: { top: -Math.max(0, sheetTop.get()) },
	}));

	return (
		<View className="bg-background flex-1">
			<RailMap padding={mapPadding} position={position} />
			<Animated.View
				animatedProps={touchArea}
				collapsable={false}
				style={{ flex: 1, overflow: "hidden" }}
			>
				<SheetTop value={sheetTop}>
					<TabLocation value={location}>{children}</TabLocation>
				</SheetTop>
			</Animated.View>
		</View>
	);
}

interface Props {
	children: ReactNode;
	ref?: Ref<BottomSheet>;
	title?: string;
}

export function MapSheet({ children, ref, title }: Props) {
	const insets = useSafeAreaInsets();
	const surface = useThemeColor("surface");
	const sheetTop = use(SheetTop);
	const isFocused = useIsFocused();

	const header = useCallback(
		() => (
			<View className="px-5">
				<View
					className="items-center justify-center"
					style={{ height: SHEET_HANDLE_HEIGHT }}
				>
					<View className="bg-separator h-1 w-9 rounded-full" />
				</View>
				{title ? (
					<Text
						accessibilityRole="header"
						className="text-foreground font-body mt-1 mb-2 text-[32px] leading-[38px] tracking-[-0.6px]"
					>
						{title}
					</Text>
				) : null}
			</View>
		),
		[title]
	);

	return (
		<View className="flex-1">
			<BottomSheet
				// The library makes the sheet one element, which hides its contents
				// from VoiceOver.
				accessible={false}
				animatedPosition={isFocused ? sheetTop : undefined}
				animateOnMount={false}
				backgroundStyle={{ backgroundColor: surface, borderRadius: 28 }}
				enableDynamicSizing={false}
				handleComponent={header}
				index={SHEET_MIDDLE}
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
	);
}

/** A tab without a sheet. It covers the shared map, and takes every touch. */
export function PlainTab({ children }: { children: ReactNode }) {
	const sheetTop = use(SheetTop);
	const isFocused = useIsFocused();

	useEffect(() => {
		if (isFocused) {
			sheetTop?.set(0);
		}
	}, [isFocused, sheetTop]);

	return <View className="bg-surface flex-1">{children}</View>;
}
