/**
 * The app's one screen. From back to front: the map, the drawer, the tab bar,
 * and the panel for putting a trip together. Tabs only change what's in the
 * drawer.
 */
import type BottomSheet from "@gorhom/bottom-sheet";
import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import type { ViewProps } from "react-native";
import { useWindowDimensions, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedProps } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	DRAWER_FULL,
	DRAWER_LOW,
	DRAWER_LOW_SHARE,
	Drawer,
	DrawerControl,
	DrawerHeader,
	DrawerTitle,
	SEARCH_FIELD_CLEARANCE,
	TAB_BAR_CLEARANCE,
} from "@/components/drawer";
import type { MapTrip } from "@/components/main-map";
import { MainMap } from "@/components/main-map";
import { StationList, StationsHeader } from "@/components/station-list";
import { TripDrawer } from "@/components/trip/trip-drawer";
import { PANEL_HEIGHT, TripPanel } from "@/components/trip/trip-panel";
import type { TripAnswer } from "@/hooks/use-active-trip";
import { useActiveTrip } from "@/hooks/use-active-trip";
import { useCurrentPosition } from "@/hooks/use-current-position";
import { useTab } from "@/hooks/use-tab";
import { missingStation } from "@/lib/draft";
import { useDraft } from "@/stores/draft-store";

const TITLES = { "/insights": "Insights", "/social": "Social" };

const mapTrip = ({
	search: { isSearching, planned },
	trip: { from, to, usual },
}: TripAnswer): MapTrip => {
	let way: MapTrip["way"] = isSearching ? "finding" : "none";
	if (planned) {
		way = planned.plan.pick === "none" ? "none" : planned.plan.journey;
	}
	return { from, subject: [from, to, usual].join(" "), to, way };
};

export function MapTabs({ children }: { children: ReactNode }) {
	const drawer = useRef<BottomSheet>(null);
	const insets = useSafeAreaInsets();
	const { height, width } = useWindowDimensions();
	const keyboard = useReanimatedKeyboardAnimation();
	const tab = useTab();
	const draft = useDraft((s) => s.draft);
	// Asked for once it's of use, which is when they're picking a station.
	const location = useCurrentPosition({
		canAsk: tab === "/search" || (draft !== null && !draft.from),
	});
	const position =
		location.current.status === "found" ? location.current.position : undefined;
	const { answer, isPlanning, others, shown } = useActiveTrip(position);
	const [panelHeight, setPanelHeight] = useState(PANEL_HEIGHT);

	const isSearchTab = tab === "/search";
	const isPicking = draft !== null && missingStation(draft) !== null;

	// Fixed, as the map would jump if this changed along with the drawer.
	const lowDrawer = (height - insets.top) * DRAWER_LOW_SHARE;
	const padding = useMemo(
		() => ({ bottom: lowDrawer, left: 0, right: 0, top: insets.top }),
		[insets.top, lowDrawer]
	);
	const window = useMemo(
		() => ({
			bottom: height - (isPlanning ? panelHeight : lowDrawer),
			top: insets.top,
			width,
		}),
		[height, insets.top, isPlanning, lowDrawer, panelHeight, width]
	);

	// The tabs cover the whole screen, even though only their bar shows. On iOS a
	// negative hitSlop shrinks their touch area to just the bar, or the search
	// field on top of the keyboard.
	const touchArea = useAnimatedProps<ViewProps>(() => ({
		hitSlop: {
			top:
				Math.max(
					TAB_BAR_CLEARANCE,
					// The keyboard's height arrives as a negative offset.
					SEARCH_FIELD_CLEARANCE - keyboard.height.get()
				) - height,
		},
	}));

	let header: ReactNode = <StationsHeader isSearchTab={isSearchTab} />;
	let content: ReactNode = (
		<StationList isSearchTab={isSearchTab} location={location} />
	);
	if (tab === "/social" || tab === "/insights") {
		header = (
			<DrawerHeader>
				<DrawerTitle>{TITLES[tab]}</DrawerTitle>
			</DrawerHeader>
		);
		content = null;
	} else if (tab === "/" && shown && answer && !draft) {
		header = null;
		content = (
			<TripDrawer
				answer={answer}
				// Another trip starts from the top.
				key={shown.trip.id}
				others={others}
				shown={shown}
			/>
		);
	}

	let rest: typeof DRAWER_FULL | typeof DRAWER_LOW | null = DRAWER_LOW;
	if (isPlanning) {
		rest = null;
	} else if (isSearchTab || (tab === "/" && isPicking)) {
		rest = DRAWER_FULL;
	}

	return (
		<View className="bg-background flex-1">
			<MainMap
				padding={padding}
				position={position}
				trip={answer && mapTrip(answer)}
				window={window}
			/>
			<Drawer header={header} ref={drawer} rest={rest}>
				{content}
			</Drawer>
			<Animated.View
				animatedProps={touchArea}
				collapsable={false}
				pointerEvents={isPlanning ? "none" : "auto"}
				style={{
					bottom: 0,
					left: 0,
					overflow: "hidden",
					position: "absolute",
					right: 0,
					top: 0,
				}}
			>
				<DrawerControl value={drawer}>{children}</DrawerControl>
			</Animated.View>
			{isPlanning && answer && draft ? (
				<TripPanel answer={answer} draft={draft} onHeight={setPanelHeight} />
			) : null}
		</View>
	);
}
