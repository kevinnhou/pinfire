/**
 * A station as a card: its name, then each of its lines as a band, coded at the
 * right edge and fading into dots towards the name.
 */
import { memo } from "react";
import { Image, Text, View } from "react-native";

import { STATION_DATA } from "@/data/stations.gen";
import type { Station } from "@/lib/stations";

const DITHER = require("../assets/images/line-dither.png");
/** Must match scripts/generate-dither.ts. */
const DITHER_SIZE = { height: 120, width: 156 };
const TAG_WIDTH = 30;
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

const LINES = new Map(STATION_DATA.lines.map((line) => [line.id, line]));

/** `offset` is how far down the card this band starts, so the dots line up. */
function LineBand({ id, offset }: { id: string; offset: number }) {
	const line = LINES.get(id);
	if (!line) {
		throw new Error(`Unknown line ${id}`);
	}

	return (
		<View className="flex-1 flex-row">
			<View className="flex-1 overflow-hidden">
				<Image
					source={DITHER}
					style={[
						DITHER_SIZE,
						{ position: "absolute", top: -offset, transform: [{ scaleX: -1 }] },
					]}
					tintColor={line.colour}
				/>
			</View>
			<View
				className="items-center justify-center"
				style={{ backgroundColor: line.colour, width: TAG_WIDTH }}
			>
				{/* Never grows: Central's seven bands have no room to spare. */}
				<Text
					className="font-label text-[10px] leading-[10px]"
					maxFontSizeMultiplier={1}
					style={{ color: line.textColour }}
				>
					{id}
				</Text>
			</View>
		</View>
	);
}

interface Props {
	distance?: string;
	height: number;
	station: Station;
}

function Row({ distance, height, station }: Props) {
	const away = distance ? `, ${distance} away` : "";
	const band = (height - GAP) / station.lines.length;

	return (
		<View
			accessibilityLabel={`${station.name}, lines ${station.lines.join(", ")}${away}`}
			accessible
			className="px-3"
			style={{ height }}
		>
			<View
				className="bg-surface-secondary overflow-hidden rounded-2xl"
				style={{ borderCurve: "continuous", height: height - GAP }}
			>
				<View
					className="absolute inset-y-0 right-0"
					style={{ width: TAG_WIDTH + DITHER_SIZE.width }}
				>
					{station.lines.map((id, index) => (
						<LineBand id={id} key={id} offset={index * band} />
					))}
				</View>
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
