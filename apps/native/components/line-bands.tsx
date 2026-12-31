/** A station's lines as bands of colour, fading into dots towards its name. */
import { Image, Text, View } from "react-native";

import { STATION_DATA } from "@/data/stations.gen";
import type { Station } from "@/lib/stations";

const DITHER = require("../assets/images/line-dither.png");
const SOFT_DITHER = require("../assets/images/line-dither-soft.png");
/** Must match scripts/generate-dither.ts. */
const DITHER_SIZE = { dot: 2, height: 352, width: 156 };
const TAG_WIDTH = 30;
/** A band shorter than this has no room for its line's code. */
const MIN_CODE_HEIGHT = 10;

const LINES = new Map(STATION_DATA.lines.map((line) => [line.id, line]));

/**
 * How far down the wave each station starts, 0 to 1. Steps of the golden ratio
 * keep stations that are next to each other in the list far apart on it.
 */
const WAVE_STARTS = new Map(
	STATION_DATA.stations.map(({ id }, index) => [id, (index * 0.618_034) % 1])
);

interface Props {
	/** Of all the bands together. */
	height: number;
	/** Fades the dots out as they thin. */
	isSoft?: boolean;
	/** Magnifies the dots. */
	scale?: number;
	station: Station;
}

export function LineBands({
	height,
	isSoft = false,
	scale = 1,
	station: { id: stationId, lines },
}: Props) {
	const band = height / lines.length;
	const dither = {
		height: DITHER_SIZE.height * scale,
		width: DITHER_SIZE.width * scale,
	};
	// Whole dots, so none are cut at the card's top edge.
	const dot = DITHER_SIZE.dot * scale;
	const waveTop =
		Math.floor(
			((WAVE_STARTS.get(stationId) ?? 0) * (dither.height - height)) / dot
		) * dot;

	return (
		<View
			className="absolute top-0 right-0"
			style={{ width: TAG_WIDTH + dither.width }}
		>
			{lines.map((id, index) => {
				const line = LINES.get(id);
				if (!line) {
					throw new Error(`Unknown line ${id}`);
				}
				return (
					<View className="flex-row" key={id} style={{ height: band }}>
						<View className="flex-1 overflow-hidden">
							<Image
								source={isSoft ? SOFT_DITHER : DITHER}
								style={[
									dither,
									{
										position: "absolute",
										// Lines the dots up from one band to the next.
										top: -waveTop - index * band,
										transform: [{ scaleX: -1 }],
									},
								]}
								tintColor={line.colour}
							/>
						</View>
						<View
							className="items-center justify-center"
							style={{ backgroundColor: line.colour, width: TAG_WIDTH }}
						>
							{band >= MIN_CODE_HEIGHT ? (
								// Never grows: Central's seven bands have no room to spare.
								<Text
									className="font-label text-[10px] leading-[10px]"
									maxFontSizeMultiplier={1}
									style={{ color: line.textColour }}
								>
									{id}
								</Text>
							) : null}
						</View>
					</View>
				);
			})}
		</View>
	);
}
