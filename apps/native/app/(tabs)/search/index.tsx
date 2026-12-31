import type BottomSheet from "@gorhom/bottom-sheet";
import type { BottomSheetSectionListMethods } from "@gorhom/bottom-sheet";
import { BottomSheetSectionList } from "@gorhom/bottom-sheet";
import { Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { SearchX } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Linking,
	Pressable,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SearchBarCommands } from "react-native-screens";

import { DataCredit } from "@/components/data-credit";
import { LetterRail } from "@/components/letter-rail";
import {
	MapSheet,
	SHEET_FULL,
	SHEET_LOW,
	SHEET_MIDDLE,
	TAB_BAR_CLEARANCE,
} from "@/components/map-sheet";
import {
	MAX_FONT_SCALE,
	rowHeight,
	StationRow,
} from "@/components/station-row";
import { STATION_DATA } from "@/data/stations.gen";
import type { CurrentPosition } from "@/hooks/use-current-position";
import { useCurrentPosition } from "@/hooks/use-current-position";
import { sectionCells } from "@/lib/section-layout";
import type { Station, StationDistance } from "@/lib/stations";
import { byDistance, formatDistance, searchStations } from "@/lib/stations";

/** Shown under "No stations found". */
const FALLBACK_COUNT = 5;

type Order = "nearest" | "name";

interface Section {
	data: Station[];
	key: string;
	letter?: string;
}

/** One section per first letter. Expects stations already in name order. */
const byLetter = (stations: Station[]): Section[] => {
	const sections: Section[] = [];
	for (const station of stations) {
		const [letter] = station.name;
		const last = sections.at(-1);
		if (last?.key === letter) {
			last.data.push(station);
		} else {
			sections.push({ data: [station], key: letter, letter });
		}
	}
	return sections;
};

const A_TO_Z = byLetter(STATION_DATA.stations);
const LETTERS = A_TO_Z.map(({ key }) => key);

/**
 * Typing: the matches, or the closest stations if there are none. Otherwise all
 * stations, nearest first or by name.
 */
const toSections = (
	query: string,
	order: Order,
	ranked: StationDistance[] | undefined
): Section[] => {
	const nearestFirst = ranked?.map(({ station }) => station);
	if (query.trim()) {
		// Searching in distance order makes the closest of equal matches come first.
		const matches = searchStations(
			nearestFirst ?? STATION_DATA.stations,
			query
		);
		return matches.length > 0
			? [{ data: matches, key: "matches" }]
			: [
					{
						data: nearestFirst?.slice(0, FALLBACK_COUNT) ?? [],
						key: "fallback",
					},
				];
	}
	return order === "name"
		? A_TO_Z
		: [{ data: nearestFirst ?? [], key: "nearest" }];
};

/** Why there's nothing sorted by distance yet. */
function LocationNote({ status }: { status: CurrentPosition["status"] }) {
	if (status === "denied") {
		return (
			<Pressable
				accessibilityRole="button"
				className="px-7 py-3 active:opacity-50"
				onPress={() => Linking.openSettings()}
			>
				<Text className="text-muted font-body text-[16px]">
					Location is off, so nearby stations can't be shown.
				</Text>
				<Text className="text-foreground font-body mt-2 text-[16px] underline">
					Open Settings
				</Text>
			</Pressable>
		);
	}

	return (
		<View className="flex-row items-center gap-3 px-7 py-3">
			{status === "locating" ? <ActivityIndicator /> : null}
			<Text className="text-muted font-body text-[16px]">
				{status === "locating" ? "Locating…" : "Can't get your location."}
			</Text>
		</View>
	);
}

function NoMatches() {
	const muted = useThemeColor("muted");

	return (
		<View className="items-center gap-3 py-8">
			<SearchX color={muted} size={36} strokeWidth={1.5} />
			<Text className="text-foreground font-body text-[20px]">
				No stations found
			</Text>
		</View>
	);
}

export default function SearchIndex() {
	const sheet = useRef<BottomSheet>(null);
	const searchBar = useRef<SearchBarCommands | null>(null);
	const ink = useThemeColor("foreground");
	const list = useRef<BottomSheetSectionListMethods | null>(null);
	const insets = useSafeAreaInsets();
	const { fontScale } = useWindowDimensions();
	const [query, setQuery] = useState("");
	const [order, setOrder] = useState<Order>("nearest");
	const [sheetIndex, setSheetIndex] = useState(SHEET_MIDDLE);
	// The one place that asks: here it's clear what location is for.
	const location = useCurrentPosition({ askPermission: true });
	const position = location.status === "found" ? location.position : undefined;

	const ranked = useMemo(
		() => position && byDistance(STATION_DATA.stations, position),
		[position]
	);
	const distances = useMemo(
		() =>
			new Map(
				ranked?.map(({ station, metres }) => [
					station.id,
					formatDistance(metres),
				])
			),
		[ranked]
	);
	// Without a location there's no nearest, so the list goes by name.
	const isUnlocated =
		location.status === "denied" || location.status === "unavailable";
	const shownOrder: Order = isUnlocated ? "name" : order;
	const sections = useMemo(
		() => toSections(query, shownOrder, ranked),
		[query, shownOrder, ranked]
	);
	const isBrowsing = query.trim() === "";
	const isByName = isBrowsing && shownOrder === "name";
	// Says why nothing is sorted by distance.
	const hasNote =
		isBrowsing && !position && (isUnlocated || order === "nearest");
	const [noteHeight, setNoteHeight] = useState(0);
	const isFull = sheetIndex === SHEET_FULL;

	const height = rowHeight(fontScale);
	const letterHeight = 16 + 14 * Math.min(fontScale, MAX_FONT_SCALE);
	const cells = useMemo(
		() =>
			sectionCells(
				A_TO_Z.map(({ data }) => data.length),
				letterHeight,
				height,
				hasNote ? noteHeight : 0
			),
		[letterHeight, height, hasNote, noteHeight]
	);

	const scrollTo = useCallback((sectionIndex: number) => {
		list.current?.scrollToLocation({
			animated: false,
			itemIndex: 0,
			sectionIndex,
		});
	}, []);
	/** A letter picked before the list could scroll to it. */
	const wanted = useRef<number | null>(null);
	useEffect(() => {
		// The list is now drawn by name, and the sheet high enough to scroll it.
		if (isByName && isFull && wanted.current !== null) {
			scrollTo(wanted.current);
			wanted.current = null;
		}
	}, [isByName, isFull, scrollTo]);

	const showLetter = (sectionIndex: number) => {
		if (isByName && isFull) {
			scrollTo(sectionIndex);
			return;
		}
		wanted.current = sectionIndex;
		setOrder("name");
		sheet.current?.snapToIndex(SHEET_FULL);
	};
	// Each press of the arrow gives a new list, so it starts at the top even when
	// the sheet is too low for the old one to scroll.
	const [returns, setReturns] = useState(0);
	// Using the rail is browsing, not typing.
	const hideKeyboard = () => searchBar.current?.blur();
	const listHeader = () => {
		if (sections[0].key === "fallback") {
			return <NoMatches />;
		}
		return hasNote ? (
			<View
				onLayout={({ nativeEvent }) => setNoteHeight(nativeEvent.layout.height)}
			>
				<LocationNote status={location.status} />
			</View>
		) : undefined;
	};
	const showNearest = () => {
		hideKeyboard();
		wanted.current = null;
		setOrder("nearest");
		setReturns((count) => count + 1);
	};

	return (
		<>
			{/* iOS puts this field in the tab bar, and focuses it when the tab is picked. */}
			<Stack.SearchBar
				hideWhenScrolling={false}
				// The list stays usable while the field is in use.
				obscureBackground={false}
				onCancelButtonPress={() => sheet.current?.snapToIndex(SHEET_MIDDLE)}
				onChangeText={({ nativeEvent }) => setQuery(nativeEvent.text)}
				// Only the sheet moves. Picking this tab focuses the field, so
				// redrawing the list here would slow the switch.
				onFocus={() => sheet.current?.snapToIndex(SHEET_FULL)}
				onSearchButtonPress={hideKeyboard}
				placeholder="Station name"
				ref={searchBar}
				tintColor={ink}
			/>
			<MapSheet onChange={setSheetIndex} position={position} ref={sheet}>
				<View className="flex-1">
					<BottomSheetSectionList
						// Keeps the last results clear of the keyboard.
						automaticallyAdjustKeyboardInsets
						contentContainerStyle={{
							paddingBottom: insets.bottom + TAB_BAR_CLEARANCE,
							// Keeps the cards clear of the rail.
							paddingRight: isBrowsing ? 16 : 0,
						}}
						getItemLayout={
							isByName
								? (_: unknown, index: number) => ({ ...cells[index], index })
								: undefined
						}
						// Only a few screens of cards are kept. By default the list builds
						// nearly all of them, which made switching to this tab slow.
						initialNumToRender={8}
						// A new list for each order, so it starts from the top.
						key={isBrowsing ? `${shownOrder}-${returns}` : "search"}
						keyboardDismissMode="on-drag"
						keyboardShouldPersistTaps="handled"
						keyExtractor={(station: Station) => station.id}
						ListFooterComponent={isBrowsing ? DataCredit : undefined}
						ListHeaderComponent={listHeader()}
						ref={list}
						renderItem={({ item }: { item: Station }) => (
							<StationRow
								distance={distances.get(item.id)}
								height={height}
								station={item}
							/>
						)}
						renderSectionHeader={({ section }: { section: Section }) =>
							section.letter ? (
								<Text
									accessibilityRole="header"
									className="text-muted font-label px-7 pt-2.5 pb-1.5 text-[11px] leading-[14px]"
									maxFontSizeMultiplier={MAX_FONT_SCALE}
									style={{ height: letterHeight }}
								>
									{section.letter}
								</Text>
							) : null
						}
						sections={sections}
						stickySectionHeadersEnabled={false}
						windowSize={5}
					/>
					{isBrowsing ? (
						<LetterRail
							isDisabled={sheetIndex === SHEET_LOW}
							isLive={isFull}
							isNearest={shownOrder === "nearest"}
							letters={LETTERS}
							onDone={hideKeyboard}
							onNearest={showNearest}
							onPick={showLetter}
						/>
					) : null}
				</View>
			</MapSheet>
		</>
	);
}
