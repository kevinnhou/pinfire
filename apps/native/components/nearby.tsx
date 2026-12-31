/**
 * The closest stations, seen as if looking down the track: the nearest is huge
 * and each one after it smaller, dots and all. The page's colours are inverted
 * here, so it stands apart from the A to Z list below.
 */
import { memo } from "react";
import { Text, View } from "react-native";

import { LineBands } from "@/components/line-bands";
import { describeStation, MAX_FONT_SCALE } from "@/components/station-row";
import { wrappedNameSize } from "@/lib/name-size";
import type { StationDistance } from "@/lib/stations";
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

interface Props {
	fontScale: number;
	stations: readonly StationDistance[];
}

function NearbyStations({ fontScale, stations }: Props) {
	return (
		<View className="px-3" style={{ height: nearbyHeight(fontScale) }}>
			<View
				className="bg-foreground overflow-hidden rounded-2xl"
				style={{ borderCurve: "continuous", gap: STATION_GAP }}
			>
				{stations.map(({ metres, station }, index) => {
					const depth = DEPTHS[index];
					const isClosest = index === 0;
					const height = depth.height * growth(fontScale);
					const distance = formatDistance(metres);
					// Grows with the text, so larger text isn't shrunk back down.
					const nameWidth = NAME_WIDTH * growth(fontScale);
					const isWrapped = isClosest && station.name.includes(" ");
					const nameSize = isWrapped
						? wrappedNameSize(station.name, nameWidth, depth.name)
						: depth.name;
					return (
						<View
							accessibilityLabel={describeStation(station, distance)}
							accessible
							key={station.id}
							style={{ height }}
						>
							<LineBands
								height={height}
								isSoft
								scale={depth.dots}
								station={station}
							/>
							<View className="absolute inset-y-0 right-10 left-4 items-start justify-center">
								<Text
									adjustsFontSizeToFit
									className="text-surface font-body"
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
									className="text-surface font-data opacity-70"
									maxFontSizeMultiplier={MAX_FONT_SCALE}
									style={{ fontSize: depth.distance }}
								>
									{distance}
								</Text>
							</View>
						</View>
					);
				})}
			</View>
		</View>
	);
}

export const Nearby = memo(NearbyStations);
