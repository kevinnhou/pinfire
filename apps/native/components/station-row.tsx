/** A station as a card: its name and distance, then its lines. */
import { memo } from "react";
import { Text, View } from "react-native";

import { LineBands } from "@/components/line-bands";
import type { Station } from "@/lib/stations";

const GAP = 6;

/** Text grows with the system size up to here, so rows stay one height. */
export const MAX_FONT_SCALE = 1.4;

/** Every row is this tall, which lets the list jump straight to a letter. */
export const rowHeight = (fontScale: number): number =>
	18 + 60 * Math.min(fontScale, MAX_FONT_SCALE) + GAP;

/**
 * Names stop growing here, so the longest word ("Macdonaldtown") still fits its
 * column instead of breaking in two.
 */
const MAX_NAME_SCALE = 1.05;

/** What VoiceOver reads for a station. */
export const describeStation = (
	{ lines, name }: Station,
	distance?: string
): string =>
	`${name}, lines ${lines.join(", ")}${distance ? `, ${distance} away` : ""}`;

interface Props {
	distance?: string;
	height: number;
	station: Station;
}

function Row({ distance, height, station }: Props) {
	return (
		<View
			accessibilityLabel={describeStation(station, distance)}
			accessible
			className="px-3"
			style={{ height }}
		>
			<View
				className="bg-surface-secondary overflow-hidden rounded-2xl"
				style={{ borderCurve: "continuous", height: height - GAP }}
			>
				<LineBands height={height - GAP} lines={station.lines} />
				<View className="absolute inset-y-0 left-4 w-[200px] items-start justify-center">
					<Text
						className="text-foreground font-body text-[24px] leading-[26px] tracking-[-0.5px]"
						maxFontSizeMultiplier={MAX_NAME_SCALE}
						numberOfLines={2}
					>
						{station.name}
					</Text>
					{distance ? (
						<Text
							className="text-muted font-data text-[13px] leading-[15px]"
							maxFontSizeMultiplier={MAX_FONT_SCALE}
						>
							{distance}
						</Text>
					) : null}
				</View>
			</View>
		</View>
	);
}

export const StationRow = memo(Row);
