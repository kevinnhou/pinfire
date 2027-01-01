/** A list of every station to pick one from, with a question at the top. */
import { Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useMemo, useState } from "react";
import { SectionList, Text, useWindowDimensions, View } from "react-native";

import { NEARBY_COUNT, Nearby } from "@/components/nearby";
import { NoMatches } from "@/components/no-matches";
import {
	MAX_FONT_SCALE,
	rowHeight,
	StationRow,
} from "@/components/station-row";
import { Question } from "@/components/trip/headline";
import { STATION_DATA } from "@/data/stations.gen";
import { MATCHES, NEARBY, stationSections } from "@/lib/station-sections";
import type { Position, Station } from "@/lib/stations";
import { byDistance, formatDistance } from "@/lib/stations";

/** Nearby arrives late. It slides in at the top, and moves nothing further down. */
const KEEP_PLACE = { autoscrollToTopThreshold: 0, minIndexForVisible: 0 };

interface Props {
	/** A station that can't be picked, by its TfNSW stop ID. */
	except?: string;
	onPick: (station: Station) => void;
	/** Puts the closest stations first. */
	position?: Position;
	question: readonly [string, string];
}

export function StationPicker({ except, onPick, position, question }: Props) {
	const ink = useThemeColor("foreground");
	const { fontScale } = useWindowDimensions();
	const [query, setQuery] = useState("");
	const isSearching = query.trim() !== "";

	const nearestFirst = useMemo(
		() =>
			position &&
			byDistance(
				STATION_DATA.stations.filter(({ id }) => id !== except),
				position
			),
		[except, position]
	);
	const sections = useMemo(
		() =>
			stationSections(query, nearestFirst).map(({ data, key }) => ({
				data: data.filter(({ id }) => id !== except),
				key,
			})),
		[except, nearestFirst, query]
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
	const hasMatches = sections.some(
		({ data, key }) => key === MATCHES && data.length > 0
	);

	return (
		<>
			<Stack.SearchBar
				hideWhenScrolling={false}
				obscureBackground={false}
				onChangeText={({ nativeEvent }) => setQuery(nativeEvent.text)}
				// Left out, iOS would fill in "Search".
				placeholder=" "
				tintColor={ink}
			/>
			{/* Puts the field at the bottom, in reach of a thumb. */}
			<Stack.Toolbar>
				<Stack.Toolbar.SearchBarSlot />
			</Stack.Toolbar>
			<SectionList
				automaticallyAdjustKeyboardInsets
				className="bg-surface"
				contentContainerClassName="pb-6"
				contentInsetAdjustmentBehavior="automatic"
				initialNumToRender={8}
				// Results are a new list, so they start from the top.
				key={isSearching ? "results" : "stations"}
				keyboardDismissMode="on-drag"
				keyboardShouldPersistTaps="handled"
				keyExtractor={({ id }) => id}
				ListHeaderComponent={
					isSearching ? (
						<View>{hasMatches ? null : <NoMatches />}</View>
					) : (
						<View className="px-6 pt-2.5 pb-6">
							<Question lines={question} />
						</View>
					)
				}
				maintainVisibleContentPosition={isSearching ? undefined : KEEP_PLACE}
				renderItem={({ item }) => (
					<StationRow
						distance={distances.get(item.id)}
						height={rowHeight(fontScale)}
						onPress={onPick}
						station={item}
					/>
				)}
				renderSectionHeader={({ section: { key } }) => {
					if (key === MATCHES) {
						return null;
					}
					if (key === NEARBY) {
						return (
							<Nearby
								fontScale={fontScale}
								onPress={onPick}
								stations={nearestFirst?.slice(0, NEARBY_COUNT) ?? []}
							/>
						);
					}
					return (
						<Text
							accessibilityRole="header"
							className="text-muted font-label px-7 pt-2.5 pb-1.5 text-[11px] leading-[14px]"
							maxFontSizeMultiplier={MAX_FONT_SCALE}
						>
							{key}
						</Text>
					);
				}}
				sections={sections}
				showsVerticalScrollIndicator={false}
				stickySectionHeadersEnabled={false}
				windowSize={5}
			/>
		</>
	);
}
