/** A tab: the map, with its content in a sheet that's dragged up and down. */
import BottomSheet from "@gorhom/bottom-sheet";
import { useFocusEffect } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { ReactNode, Ref } from "react";
import { useCallback, useMemo, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RailMap } from "@/components/rail-map";
import type { Position } from "@/lib/stations";

/** Mostly map, with the top of the sheet's content still in view. */
const LOW_PERCENT = 38;
const MIDDLE_PERCENT = 55;
const SNAP_POINTS = [`${LOW_PERCENT}%`, `${MIDDLE_PERCENT}%`, "100%"];
export const SHEET_MIDDLE_SHARE = MIDDLE_PERCENT / 100;
export const SHEET_LOW = 0;
export const SHEET_MIDDLE = 1;
export const SHEET_FULL = 2;
/** Room to scroll the last row clear of the floating tab bar. */
export const TAB_BAR_CLEARANCE = 90;

interface Props {
	children: ReactNode;
	/** Called with the height the sheet settles at. */
	onChange?: (index: number) => void;
	position?: Position;
	ref?: Ref<BottomSheet>;
	title?: string;
}

export function MapSheet({ children, onChange, position, ref, title }: Props) {
	const insets = useSafeAreaInsets();
	const { height } = useWindowDimensions();
	const surface = useThemeColor("surface");

	// Every tab has its own map. Each is made when its tab is first seen, not all
	// at launch, and a frame late so the tab itself shows at once.
	const [hasMap, setHasMap] = useState(false);
	useFocusEffect(
		useCallback(() => {
			const frame = requestAnimationFrame(() => setHasMap(true));
			return () => cancelAnimationFrame(frame);
		}, [])
	);

	// Puts the Apple Maps logo just above the sheet at its lowest. Held steady so
	// typing in the sheet doesn't redraw the map and its stations.
	const mapPadding = useMemo(
		() => ({
			bottom: ((height - insets.top) * LOW_PERCENT) / 100,
			left: 0,
			right: 0,
			top: insets.top,
		}),
		[height, insets.top]
	);

	const header = useCallback(
		() => (
			<View className="px-5 pt-2 pb-2">
				<View className="bg-separator h-1 w-9 self-center rounded-full" />
				{title ? (
					<Text
						accessibilityRole="header"
						className="text-foreground font-body mt-3 text-[32px] leading-[38px] tracking-[-0.6px]"
					>
						{title}
					</Text>
				) : null}
			</View>
		),
		[title]
	);

	return (
		<View className="bg-background flex-1">
			{hasMap ? <RailMap padding={mapPadding} position={position} /> : null}
			<BottomSheet
				animateOnMount={false}
				backgroundStyle={{ backgroundColor: surface, borderRadius: 28 }}
				enableDynamicSizing={false}
				handleComponent={header}
				index={SHEET_MIDDLE}
				keyboardBehavior="extend"
				keyboardBlurBehavior="restore"
				onChange={onChange}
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
