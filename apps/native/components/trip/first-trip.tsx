/** Pulse before there are any trips. */
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import {
	Pressable,
	ScrollView,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_CLEARANCE } from "@/components/map-sheet";
import { MAX_FONT_SCALE, StationRow } from "@/components/station-row";
import { Question } from "@/components/trip/headline";
import { STATION_DATA } from "@/data/stations.gen";

/** Where most people go to work in the city. */
const CITY = [
	"Central",
	"Town Hall",
	"Wynyard",
	"Martin Place",
	"North Sydney",
].flatMap(
	(name) => STATION_DATA.stations.find((station) => station.name === name) ?? []
);
/** With the gap under each, so all five fit on a phone. */
const ROW_HEIGHT = 70;

export function FirstTrip({ header }: { header: ReactNode }) {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const ink = useThemeColor("foreground");
	const { fontScale } = useWindowDimensions();

	return (
		<ScrollView
			alwaysBounceVertical={false}
			contentContainerStyle={{
				paddingBottom: insets.bottom + TAB_BAR_CLEARANCE,
			}}
			contentInsetAdjustmentBehavior="never"
			showsVerticalScrollIndicator={false}
		>
			{header}
			<View className="px-6 pt-2.5 pb-5">
				<Question lines={["Where do", "you go?"]} />
				<Text
					className="text-foreground/70 font-body mt-3.5 text-[22px] leading-[29px] tracking-[-0.5px]"
					maxFontSizeMultiplier={1.3}
				>
					Your main trip. PINFIRE finds the train and keeps watch.
				</Text>
			</View>
			{CITY.map((station) => (
				<StationRow
					height={ROW_HEIGHT * Math.min(fontScale, MAX_FONT_SCALE)}
					key={station.id}
					onPress={({ id }) =>
						router.push({ params: { to: id }, pathname: "/trip/from" })
					}
					station={station}
				/>
			))}
			<Pressable
				accessibilityRole="button"
				className="min-h-[54px] flex-row items-center justify-between px-7 active:opacity-50"
				onPress={() => router.push("/trip/to")}
			>
				<Text
					className="text-foreground/70 font-body text-[19px]"
					maxFontSizeMultiplier={1.4}
				>
					Another station
				</Text>
				<ChevronRight color={ink} size={20} strokeWidth={1.75} />
			</Pressable>
		</ScrollView>
	);
}
