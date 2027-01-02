/** Picks a trip's stations: the likely ones first, then every one from A to Z. */
import type { BottomSheetSectionListMethods } from "@gorhom/bottom-sheet";
import { BottomSheetSectionList, useBottomSheet } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import { Link, useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import Search from "lucide-react-native/icons/search";
import Settings from "lucide-react-native/icons/settings";
import X from "lucide-react-native/icons/x";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	Linking,
	Pressable,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	DRAWER_FULL,
	DRAWER_HEADER_HEIGHT,
	DrawerHeader,
	DrawerTitle,
	TAB_BAR_CLEARANCE,
} from "@/components/drawer";
import { LetterRail } from "@/components/letter-rail";
import { NoMatches } from "@/components/no-matches";
import {
	MAX_FONT_SCALE,
	rowHeight,
	StationRow,
} from "@/components/station-row";
import { TOP_COUNT, TopStations, topHeight } from "@/components/top-stations";
import { STATION_DATA } from "@/data/stations.gen";
import type { useCurrentPosition } from "@/hooks/use-current-position";
import { allowJump, JUMPABLE } from "@/hooks/use-jumpable-scroll";
import { missingStation } from "@/lib/draft";
import type { Section } from "@/lib/station-sections";
import {
	lettersOf,
	MATCHES,
	sectionCells,
	stationSections,
	TOP,
} from "@/lib/station-sections";
import type { Station } from "@/lib/stations";
import { byDistance, formatDistance } from "@/lib/stations";
import { popularStops } from "@/lib/trips";
import { endDraft, pickStation, useDraft } from "@/stores/draft-store";
import { clearSearch, useSearch } from "@/stores/search-store";
import { useTrips } from "@/stores/trips-store";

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

const STATIONS = new Map(STATION_DATA.stations.map((s) => [s.id, s]));
const QUESTIONS = { from: "Where from?", to: "Where are you going?" };

/** The question the list answers. On Pulse, tapping it is the way to type. */
export function StationsHeader({ isSearchTab }: { isSearchTab: boolean }) {
	const router = useRouter();
	const ink = useThemeColor("foreground");
	const draft = useDraft((s) => s.draft);
	const step = missingStation(draft) ?? "to";
	const question = QUESTIONS[step];

	return (
		<DrawerHeader>
			{isSearchTab ? (
				<DrawerTitle>{question}</DrawerTitle>
			) : (
				<Pressable
					accessibilityHint="Opens search"
					accessibilityLabel={question}
					accessibilityRole="button"
					className="min-h-11 flex-1 flex-row items-center justify-between active:opacity-50"
					onPress={() => router.navigate("/search")}
				>
					<DrawerTitle>{question}</DrawerTitle>
					<View className="size-11 items-center justify-center">
						<Search color={ink} size={22} strokeWidth={1.75} />
					</View>
				</Pressable>
			)}
			{draft ? (
				<Pressable
					accessibilityLabel="Cancel"
					accessibilityRole="button"
					className="size-11 items-center justify-center active:opacity-50"
					onPress={endDraft}
				>
					<X color={ink} size={22} strokeWidth={1.75} />
				</Pressable>
			) : null}
			{isSearchTab && !draft ? (
				<Link asChild href="/settings">
					<Pressable
						accessibilityLabel="Settings"
						accessibilityRole="button"
						className="size-11 items-center justify-center active:opacity-50"
					>
						<Settings color={ink} size={22} strokeWidth={1.5} />
					</Pressable>
				</Link>
			) : null}
		</DrawerHeader>
	);
}

interface Props {
	/** What's typed only counts where the field shows. */
	isSearchTab: boolean;
	location: ReturnType<typeof useCurrentPosition>;
}

export function StationList({
	isSearchTab,
	location: { current: location, refresh },
}: Props) {
	const router = useRouter();
	const drawer = useBottomSheet();
	const list = useRef<BottomSheetSectionListMethods | null>(null);
	const insets = useSafeAreaInsets();
	const { fontScale } = useWindowDimensions();
	const saved = useTrips();
	const step = useDraft((s) => missingStation(s.draft)) ?? "to";
	/** The other end of the trip, which can't be this one too. */
	const except = useDraft(({ draft }) =>
		step === "to" ? draft?.from : draft?.to
	);

	const typed = useSearch((s) => (isSearchTab ? s.typed : ""));
	/**
	 * What was typed when a finger touched the rail. The field keeps its text
	 * meanwhile, so the keyboard and the rail stay where they are, and the list
	 * follows the finger as it does with nothing typed. Typing again ends it.
	 */
	const [slidOver, setSlidOver] = useState<string>();
	const query = typed === slidOver ? "" : typed;

	const position = location.status === "found" ? location.position : undefined;
	const nearestFirst = useMemo(
		() => position && byDistance(STATION_DATA.stations, position),
		[position]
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

	/** The arrow shows what's nearby, even to a rider with favourites. */
	const [wantsNearby, setWantsNearby] = useState(false);
	const top = useMemo(() => {
		const nearby =
			nearestFirst
				?.map(({ station }) => station)
				.filter(({ id }) => id !== except)
				.slice(0, TOP_COUNT) ?? [];
		const popular = popularStops(saved, except).flatMap(
			(id) => STATIONS.get(id) ?? []
		);
		// A trip most likely starts from around here.
		const isNearbyFirst = step === "from" || wantsNearby;
		const [first, second] = isNearbyFirst
			? [nearby, popular]
			: [popular, nearby];
		return first.length > 0 ? first : second;
	}, [except, nearestFirst, saved, step, wantsNearby]);

	const hasTop = top.length > 0;
	const sections = useMemo(
		() => stationSections(query, { except, hasTop, nearestFirst }),
		[except, hasTop, nearestFirst, query]
	);
	// A station can be the only one with its letter.
	const letters = useMemo(() => lettersOf(except), [except]);
	const isSearching = query.trim() !== "";
	const hasMatches = sections.some(({ key }) => key === MATCHES);

	const stationHeight = rowHeight(fontScale);
	const letterHeight = 16 + 14 * Math.min(fontScale, MAX_FONT_SCALE);
	const cells = useMemo(() => {
		const headerHeights: Record<string, number> = {
			[MATCHES]: 0,
			[TOP]: topHeight(fontScale),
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

	const goTo = (key: string) => {
		clearSearch();
		// The text is gone, so the list is the same one the slide showed.
		setSlidOver(undefined);
		drawer.snapToIndex(DRAWER_FULL);
		setGoal(key);
	};
	const goToNearby = () => {
		if (location.status === "denied") {
			// iOS only asks once.
			Linking.openSettings();
		} else {
			// The rider may have moved since this opened.
			refresh();
		}
		setWantsNearby(true);
		goTo(TOP);
	};
	const pick = ({ id }: Station) => {
		Haptics.selectionAsync();
		clearSearch();
		if (pickStation(id)) {
			// The map takes over from here, with no tabs in the way.
			router.navigate("/");
		}
	};

	return (
		<>
			{/* Straight in the drawer, with no box around them. The drawer has no height
			at first, and a flex box would keep the list's full height from then on, so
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
				// Another question is a new list, and so are results. They start from
				// the top.
				key={isSearching ? "results" : step}
				keyboardDismissMode="on-drag"
				keyboardShouldPersistTaps="handled"
				keyExtractor={(station: Station) => station.id}
				ListHeaderComponent={isSearching && !hasMatches ? NoMatches : undefined}
				maintainVisibleContentPosition={isSearching ? undefined : KEEP_PLACE}
				onScrollBeginDrag={() => setGoal(null)}
				ref={list}
				renderItem={({ item }: { item: Station }) => (
					<StationRow
						distance={distances.get(item.id)}
						height={stationHeight}
						onPress={pick}
						station={item}
					/>
				)}
				renderSectionHeader={({ section }: { section: Section }) => {
					if (section.key === MATCHES) {
						return null;
					}
					if (section.key === TOP) {
						return (
							<TopStations
								distances={distances}
								fontScale={fontScale}
								onPress={pick}
								stations={top}
							/>
						);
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
				// It would start partway down the screen at the drawer's lower stops.
				// The letter rail shows the way instead.
				showsVerticalScrollIndicator={false}
				stickySectionHeadersEnabled={false}
				windowSize={5}
			/>
			<LetterRail
				headerHeight={DRAWER_HEADER_HEIGHT}
				key={except}
				letters={letters}
				location={location.status}
				onArrow={goToNearby}
				onPick={goTo}
				onSlide={(letter) => {
					setSlidOver(typed);
					setGoal(letter);
				}}
			/>
		</>
	);
}
