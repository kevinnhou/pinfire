import type BottomSheet from "@gorhom/bottom-sheet";
import type { BottomSheetSectionListMethods } from "@gorhom/bottom-sheet";
import { BottomSheetSectionList } from "@gorhom/bottom-sheet";
import { Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { SearchX } from "lucide-react-native";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Linking, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SearchBarCommands } from "react-native-screens";

import { DataCredit } from "@/components/data-credit";
import type { LocationAction } from "@/components/letter-rail";
import { LetterRail } from "@/components/letter-rail";
import {
	MapSheet,
	SHEET_FULL,
	SHEET_LOW,
	SHEET_MIDDLE,
	TAB_BAR_CLEARANCE,
	useTabLocation,
} from "@/components/map-sheet";
import {
	MAX_FONT_SCALE,
	rowHeight,
	StationRow,
} from "@/components/station-row";
import { STATION_DATA } from "@/data/stations.gen";
import { sectionCells } from "@/lib/section-layout";
import type { Order, Section } from "@/lib/station-search";
import { A_TO_Z, LETTERS, stationList } from "@/lib/station-search";
import type { Station } from "@/lib/stations";
import { byDistance, formatDistance } from "@/lib/stations";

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
	const { current: location, refresh } = useTabLocation();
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
	const { order: shownOrder, sections } = useMemo(
		() => stationList(query, order, ranked),
		[query, order, ranked]
	);
	const isBrowsing = shownOrder !== "search";
	const isByName = shownOrder === "name";
	const isFull = sheetIndex === SHEET_FULL;

	const height = rowHeight(fontScale);
	const letterHeight = 16 + 14 * Math.min(fontScale, MAX_FONT_SCALE);
	const cells = useMemo(
		() =>
			sectionCells(
				A_TO_Z.map(({ data }) => data.length),
				letterHeight,
				height
			),
		[letterHeight, height]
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
	// A pick queued on the UI thread can arrive after the list has changed order.
	const canJump = useRef<boolean>(false);
	useLayoutEffect(() => {
		canJump.current = isByName && isFull;
		if (canJump.current && wanted.current !== null) {
			scrollTo(wanted.current);
			wanted.current = null;
		}
	}, [isByName, isFull, scrollTo]);

	const showLetter = useCallback(
		(sectionIndex: number) => {
			// Even when already browsing A–Z, remember the choice across a late fix.
			setOrder("name");
			if (canJump.current) {
				scrollTo(sectionIndex);
				return;
			}
			wanted.current = sectionIndex;
			sheet.current?.snapToIndex(SHEET_FULL);
		},
		[scrollTo]
	);

	// Scrolling A–Z is browsing, so a late fix mustn't reorder the list. Below
	// full height a drag only moves the sheet.
	const keepBrowsing = useCallback(() => {
		if (isByName && isFull) {
			setOrder("name");
		}
	}, [isByName, isFull]);

	const [returns, setReturns] = useState(0);
	const hideKeyboard = useCallback(() => searchBar.current?.blur(), []);
	const requestNearest = (action: () => void) => () => {
		hideKeyboard();
		wanted.current = null;
		setOrder("nearest");
		action();
	};
	const locationAction = (): LocationAction => {
		if (location.status === "denied") {
			return {
				kind: "settings",
				onPress: requestNearest(Linking.openSettings),
			};
		}
		if (location.status === "unavailable") {
			return { kind: "retry", onPress: requestNearest(refresh) };
		}
		return {
			kind: "nearest",
			selected: shownOrder === "nearest",
			// Only reset the list when nearest is actually available.
			onPress: requestNearest(() => {
				if (position) {
					setReturns((count) => count + 1);
				}
			}),
		};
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
			<MapSheet onChange={setSheetIndex} ref={sheet}>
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
						ListHeaderComponent={
							sections[0].key === "fallback" ? NoMatches : undefined
						}
						onScrollBeginDrag={keepBrowsing}
						ref={list}
						renderItem={({ item }: { item: Station }) => (
							<StationRow
								distance={distances.get(item.id)}
								height={height}
								station={item}
							/>
						)}
						renderSectionHeader={({ section }: { section: Section }) => {
							if (section.letter) {
								return (
									<Text
										accessibilityRole="header"
										className="text-muted font-label px-7 pt-2.5 pb-1.5 text-[11px] leading-[14px]"
										maxFontSizeMultiplier={MAX_FONT_SCALE}
										style={{ height: letterHeight }}
									>
										{section.letter}
									</Text>
								);
							}
							return null;
						}}
						sections={sections}
						stickySectionHeadersEnabled={false}
						windowSize={5}
					/>
					{isBrowsing ? (
						<LetterRail
							isDisabled={sheetIndex === SHEET_LOW}
							isLive={isFull}
							letters={LETTERS}
							locationAction={locationAction()}
							onDone={hideKeyboard}
							onPick={showLetter}
						/>
					) : null}
				</View>
			</MapSheet>
		</>
	);
}
