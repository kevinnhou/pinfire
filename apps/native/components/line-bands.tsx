/** A station's lines as bands of colour, fading into dots towards its name. */
import { Image, Text, View } from "react-native";

import { STATION_DATA } from "@/data/stations.gen";
import type { Station } from "@/lib/stations";

/** These must match scripts/generate-dither.ts. */
const DOT = 2;
const LIST_DITHER = {
	height: 352,
	source: require("../assets/images/line-dither.png"),
	width: 156,
};
const NEARBY_DITHER = {
	height: 240,
	source: require("../assets/images/line-dither-nearby.png"),
	width: 234,
};
export const TAG_WIDTH = 30;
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
	/**
	 * Puts the codes on the left, with longer dots running rightwards and fading
	 * as they go. Nearby is drawn this way.
	 */
	isMirrored?: boolean;
	/** Magnifies the dots. */
	scale?: number;
	station: Station;
}

export function LineBands({
	height,
	isMirrored = false,
	scale = 1,
	station: { id: stationId, lines },
}: Props) {
	const band = height / lines.length;
	const image = isMirrored ? NEARBY_DITHER : LIST_DITHER;
	const dither = {
		height: image.height * scale,
		width: image.width * scale,
	};
	// Whole dots, so none are cut at the card's top edge.
	const dot = DOT * scale;
	const waveTop =
		Math.floor(
			((WAVE_STARTS.get(stationId) ?? 0) * (dither.height - height)) / dot
		) * dot;

	return (
		<View
			className={`absolute top-0 ${isMirrored ? "left-0" : "right-0"}`}
			style={{ width: TAG_WIDTH + dither.width }}
		>
			{lines.map((id, index) => {
				const line = LINES.get(id);
				if (!line) {
					throw new Error(`Unknown line ${id}`);
				}
				return (
					<View
						className={isMirrored ? "flex-row-reverse" : "flex-row"}
						key={id}
						style={{ height: band }}
					>
						<View className="flex-1 overflow-hidden">
							<Image
								source={image.source}
								style={[
									dither,
									{
										position: "absolute",
										// Lines the dots up from one band to the next.
										top: -waveTop - index * band,
										transform: [{ scaleX: isMirrored ? 1 : -1 }],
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
