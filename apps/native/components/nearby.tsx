/**
 * The closest stations, seen as if looking down the track: the nearest is huge
 * and each one after it smaller, dots and all. Its cards mirror the ones in the
 * A to Z list below, so it stands apart from them.
 */
import { memo } from "react";
import { Text, View } from "react-native";

import { LineBands, TAG_WIDTH } from "@/components/line-bands";
import { StationCard } from "@/components/station-card";
import { MAX_FONT_SCALE } from "@/components/station-row";
import { wrappedNameSize } from "@/lib/name-size";
import type { Station, StationDistance } from "@/lib/stations";
import { formatDistance } from "@/lib/stations";

/** From the closest station to the furthest. */
const DEPTHS = [
	{ distance: 17, dots: 1.5, height: 122, name: 42 },
	{ distance: 12, dots: 1.25, height: 60, name: 27 },
	{ distance: 11, dots: 1, height: 50, name: 22 },
	{ distance: 10, dots: 0.75, height: 42, name: 18 },
	{ distance: 9, dots: 0.5, height: 36, name: 15 },
];
export const NEARBY_COUNT = DEPTHS.length;
/** Keeps neighbours on the same line apart. */
const STATION_GAP = 2;
const BOTTOM_GAP = 6;
/** Longer names wrap or shrink, so they stay clear of the thickest dots. */
const NAME_WIDTH = 220;

const growth = (fontScale: number) => Math.min(fontScale, MAX_FONT_SCALE);

/** Always this tall, so the list can jump past it. */
export const nearbyHeight = (fontScale: number): number =>
	DEPTHS.reduce((total, { height }) => total + height * growth(fontScale), 0) +
	STATION_GAP * (NEARBY_COUNT - 1) +
	BOTTOM_GAP;

interface CardProps extends StationDistance {
	depth: (typeof DEPTHS)[number];
	fontScale: number;
	isClosest: boolean;
	onPress?: (station: Station) => void;
}

function NearbyCard({
	depth,
	fontScale,
	isClosest,
	metres,
	onPress,
	station,
}: CardProps) {
	const height = depth.height * growth(fontScale);
	const distance = formatDistance(metres);
	// Grows with the text, so larger text isn't shrunk back down.
	const nameWidth = NAME_WIDTH * growth(fontScale);
	const isWrapped = isClosest && station.name.includes(" ");
	const nameSize = isWrapped
		? wrappedNameSize(station.name, nameWidth, depth.name)
		: depth.name;

	return (
		<StationCard
			distance={distance}
			onPress={onPress}
			station={station}
			style={{ height }}
		>
			<LineBands
				height={height}
				isMirrored
				scale={depth.dots}
				station={station}
			/>
			{/* The column on the right is only as wide as its name, and the fade
			fills what's left, so the longer the name, the sooner the dots go. Both
			are at 75%: that much of the dots is gone by where the name starts. */}
			<View
				className="absolute inset-y-0 right-0 flex-row"
				style={{ left: TAG_WIDTH }}
			>
				{/* The minimum keeps a long name off the line codes. */}
				<View className="name-fade min-w-2.5 flex-1" />
				<View className="bg-surface-secondary/75 shrink items-end justify-center pr-4">
					<Text
						adjustsFontSizeToFit
						className="text-foreground font-body text-right"
						maxFontSizeMultiplier={isClosest ? 1 : MAX_FONT_SCALE}
						// A long word on its own shrinks to fit instead of breaking.
						numberOfLines={isWrapped ? 2 : 1}
						style={{
							fontSize: nameSize,
							letterSpacing: nameSize * -0.025,
							// Left out on one line, as it wouldn't shrink with the name.
							lineHeight: isWrapped ? nameSize * 1.05 : undefined,
							maxWidth: nameWidth,
						}}
					>
						{station.name}
					</Text>
					<Text
						className="text-foreground font-data opacity-70"
						maxFontSizeMultiplier={MAX_FONT_SCALE}
						style={{ fontSize: depth.distance }}
					>
						{distance}
					</Text>
				</View>
			</View>
		</StationCard>
	);
}

interface Props {
	fontScale: number;
	/** Makes each card a button. */
	onPress?: (station: Station) => void;
	stations: readonly StationDistance[];
}

function NearbyStations({ fontScale, onPress, stations }: Props) {
	return (
		<View className="px-3" style={{ height: nearbyHeight(fontScale) }}>
			<View
				className="bg-surface-secondary overflow-hidden rounded-2xl"
				style={{ borderCurve: "continuous", gap: STATION_GAP }}
			>
				{stations.map(({ metres, station }, index) => (
					<NearbyCard
						depth={DEPTHS[index]}
						fontScale={fontScale}
						isClosest={index === 0}
						key={station.id}
						metres={metres}
						onPress={onPress}
						station={station}
					/>
				))}
			</View>
		</View>
	);
}

export const Nearby = memo(NearbyStations);
