/** A station's lines as bands of colour, fading into dots towards its name. */
import { Image, Text, View } from "react-native";

import { STATION_DATA } from "@/data/stations.gen";

const DITHER = require("../assets/images/line-dither.png");
const SOFT_DITHER = require("../assets/images/line-dither-soft.png");
/** Must match scripts/generate-dither.ts. */
const DITHER_SIZE = { height: 120, width: 156 };
const TAG_WIDTH = 30;
/** A band shorter than this has no room for its line's code. */
const MIN_CODE_HEIGHT = 10;

const LINES = new Map(STATION_DATA.lines.map((line) => [line.id, line]));

interface Props {
	/** Of all the bands together. */
	height: number;
	/** Fades the dots out as they thin. */
	isSoft?: boolean;
	lines: readonly string[];
	/** Magnifies the dots. */
	scale?: number;
}

export function LineBands({ height, isSoft = false, lines, scale = 1 }: Props) {
	const band = height / lines.length;
	const dither = {
		height: DITHER_SIZE.height * scale,
		width: DITHER_SIZE.width * scale,
	};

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
										top: -index * band,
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
