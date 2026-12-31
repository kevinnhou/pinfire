import type BottomSheet from "@gorhom/bottom-sheet";
import type { BottomSheetSectionListMethods } from "@gorhom/bottom-sheet";
import { BottomSheetSectionList } from "@gorhom/bottom-sheet";
import { Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { SearchX } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SearchBarCommands } from "react-native-screens";

import { DataCredit } from "@/components/data-credit";
import { LetterRail } from "@/components/letter-rail";
import {
	MapSheet,
	SHEET_FULL,
	SHEET_MIDDLE,
	TAB_BAR_CLEARANCE,
	useTabLocation,
} from "@/components/map-sheet";
import { NEARBY_COUNT, Nearby, nearbyHeight } from "@/components/nearby";
import {
	MAX_FONT_SCALE,
	rowHeight,
	StationRow,
} from "@/components/station-row";
import { STATION_DATA } from "@/data/stations.gen";
import { allowJump, JUMPABLE } from "@/hooks/use-jumpable-scroll";
import type { Section } from "@/lib/station-sections";
import {
	LETTERS,
	MATCHES,
	NEARBY,
	sectionCells,
	stationSections,
} from "@/lib/station-sections";
import type { Station } from "@/lib/stations";
import { byDistance, formatDistance } from "@/lib/stations";

/**
 * Nearby can arrive after the rider has started browsing. What they're looking
 * at stays put, unless they're at the top, where it slides into view.
 */
const KEEP_PLACE = { autoscrollToTopThreshold: 0, minIndexForVisible: 0 };
/**
 * The least time between two jumps. A fast slide passes letters quicker than
 * their cards can be drawn, and trying to draw them all makes the rail stutter.
 */
const JUMP_GAP_MS = 100;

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
	const list = useRef<BottomSheetSectionListMethods | null>(null);
	const ink = useThemeColor("foreground");
	const insets = useSafeAreaInsets();
	const { fontScale } = useWindowDimensions();
	const { current: location, refresh } = useTabLocation();
	const [typed, setTyped] = useState("");
	/**
	 * Set from the first touch on the rail until the finger lifts. The field
	 * keeps its text meanwhile, so the keyboard and the rail stay where they are,
	 * and the list follows the finger as it does with nothing typed.
	 */
	const [isSliding, setIsSliding] = useState(false);
	const query = isSliding ? "" : typed;

	const position = location.status === "found" ? location.position : undefined;
	const nearestFirst = useMemo(
		() => position && byDistance(STATION_DATA.stations, position),
		[position]
	);
	const nearest = useMemo(
		() => nearestFirst?.slice(0, NEARBY_COUNT) ?? [],
		[nearestFirst]
	);
	const distances = useMemo(
		() =>
			new Map(
				nearestFirst?.map(({ metres, station }) => [
					station.id,
					formatDistance(metres),
				])
			),
		[nearestFirst]
	);
	const sections = useMemo(
		() => stationSections(query, nearestFirst),
		[query, nearestFirst]
	);
	const isSearching = query.trim() !== "";
	const hasMatches = sections.some(({ key }) => key === MATCHES);

	const stationHeight = rowHeight(fontScale);
	const letterHeight = 16 + 14 * Math.min(fontScale, MAX_FONT_SCALE);
	const cells = useMemo(() => {
		const headerHeights: Record<string, number> = {
			[MATCHES]: 0,
			[NEARBY]: nearbyHeight(fontScale),
		};
		return sectionCells(
			sections,
			(key) => headerHeights[key] ?? letterHeight,
			stationHeight
		);
	}, [sections, fontScale, letterHeight, stationHeight]);

	/** The section to jump to, once it's listed. */
	const [goal, setGoal] = useState<string | null>(null);
	const lastJump = useRef(0);
	useEffect(() => {
		const sectionIndex = sections.findIndex(({ key }) => key === goal);
		if (sectionIndex < 0) {
			return;
		}
		const jump = () => {
			lastJump.current = Date.now();
			allowJump();
			list.current?.scrollToLocation({
				animated: false,
				itemIndex: 0,
				sectionIndex,
			});
			setGoal(null);
		};
		const wait = lastJump.current + JUMP_GAP_MS - Date.now();
		const timer = setTimeout(jump, Math.max(0, wait));
		return () => clearTimeout(timer);
	}, [goal, sections]);

	const hideKeyboard = () => searchBar.current?.blur();
	const goTo = (key: string) => {
		hideKeyboard();
		searchBar.current?.clearText();
		setTyped("");
		// The text is gone, so the list is the same one the slide showed.
		setIsSliding(false);
		sheet.current?.snapToIndex(SHEET_FULL);
		setGoal(key);
	};
	const goToNearby = () => {
		if (location.status === "denied") {
			// iOS only asks once.
			Linking.openSettings();
		} else {
			// The rider may have moved since Search opened.
			refresh();
		}
		goTo(NEARBY);
	};

	return (
		<>
			{/* iOS puts this field in the tab bar, and focuses it when the tab is picked. */}
			<Stack.SearchBar
				hideWhenScrolling={false}
				// The list stays usable while the field is in use.
				obscureBackground={false}
				onCancelButtonPress={() => sheet.current?.snapToIndex(SHEET_MIDDLE)}
				onChangeText={({ nativeEvent }) => {
					setTyped(nativeEvent.text);
					// Typing again brings the results back.
					if (nativeEvent.text.trim() !== "") {
						setIsSliding(false);
					}
				}}
				// Only the sheet moves. Picking this tab focuses the field, so
				// redrawing the list here would slow the switch.
				onFocus={() => sheet.current?.snapToIndex(SHEET_FULL)}
				onSearchButtonPress={hideKeyboard}
				// Left out, iOS would fill in "Search".
				placeholder=" "
				ref={searchBar}
				tintColor={ink}
			/>
			<MapSheet ref={sheet}>
				{/* Straight in the sheet, with no box around them. The sheet has no height at
				first, and a flex box would keep the list's full height from then on, so
				the list would draw every station. */}
				<BottomSheetSectionList
					// Keeps the last results clear of the keyboard.
					automaticallyAdjustKeyboardInsets
					contentContainerStyle={{
						paddingBottom: insets.bottom + TAB_BAR_CLEARANCE,
						// Keeps the cards clear of the rail.
						paddingRight: 16,
					}}
					getItemLayout={(_: unknown, index: number) => ({
						...cells[index],
						index,
					})}
					// Only a few screens of cards are kept. By default the list builds
					// nearly all of them, which made switching to this tab slow.
					initialNumToRender={8}
					// Results are a new list, so they start from the top.
					key={isSearching ? "results" : "stations"}
					keyboardDismissMode="on-drag"
					keyboardShouldPersistTaps="handled"
					keyExtractor={(station: Station) => station.id}
					ListFooterComponent={isSearching ? undefined : DataCredit}
					ListHeaderComponent={
						isSearching && !hasMatches ? NoMatches : undefined
					}
					maintainVisibleContentPosition={isSearching ? undefined : KEEP_PLACE}
					onScrollBeginDrag={() => setGoal(null)}
					ref={list}
					renderItem={({ item }: { item: Station }) => (
						<StationRow
							distance={distances.get(item.id)}
							height={stationHeight}
							station={item}
						/>
					)}
					renderSectionHeader={({ section }: { section: Section }) => {
						if (section.key === MATCHES) {
							return null;
						}
						if (section.key === NEARBY) {
							return <Nearby fontScale={fontScale} stations={nearest} />;
						}
						return (
							<Text
								accessibilityRole="header"
								className="text-muted font-label px-7 pt-2.5 pb-1.5 text-[11px] leading-[14px]"
								maxFontSizeMultiplier={MAX_FONT_SCALE}
								style={{ height: letterHeight }}
							>
								{section.key}
							</Text>
						);
					}}
					{...JUMPABLE}
					sections={sections}
					// It would start partway down the screen at the sheet's lower stops.
					// The letter rail shows the way instead.
					showsVerticalScrollIndicator={false}
					stickySectionHeadersEnabled={false}
					windowSize={5}
				/>
				<LetterRail
					letters={LETTERS}
					location={location.status}
					onArrow={goToNearby}
					onPick={goTo}
					onSlide={(letter) => {
						setIsSliding(true);
						setGoal(letter);
					}}
				/>
			</MapSheet>
		</>
	);
}
