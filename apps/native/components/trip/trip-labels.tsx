/** The trip's times and stations, written beside it on the map. */
import { useThemeColor } from "heroui-native";
import { Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { toSpot } from "@/lib/playback/map-space";
import type { Position } from "@/lib/stations";
import { toVec } from "@/lib/track";
import { tracedRides } from "@/lib/trip/drawing";
import {
	LABEL_SIZES,
	placeLabels,
	routeLabels,
	routeSpots,
} from "@/lib/trip/labels";
import type { Projection, Window } from "@/lib/trip/map-view";
import type { Option } from "@/lib/trip/options";

const APPEAR = FadeIn.duration(200);
const DISAPPEAR = FadeOut.duration(110);

interface Props {
	journey: Option;
	position?: Position;
	projection: Projection;
	window: Window;
}

export function TripLabels({ journey, position, projection, window }: Props) {
	const surface = useThemeColor("surface");
	const rides = tracedRides(journey);
	if (!rides) {
		return null;
	}
	const labels = placeLabels(
		routeLabels(journey, rides),
		routeSpots(rides),
		projection,
		window,
		position && toSpot(toVec(position))
	);
	const halo = {
		textShadowColor: surface,
		textShadowOffset: { height: 0, width: 0 },
		textShadowRadius: 6,
	};

	return (
		// The drawer and the panel say the same, so VoiceOver skips these.
		<View
			accessibilityElementsHidden
			className="absolute inset-0"
			importantForAccessibility="no-hide-descendants"
			pointerEvents="none"
		>
			{labels.map(({ isBefore, key, lines, time, width, x, y }) => (
				<Animated.View
					className={`map-glow absolute ${isBefore ? "items-end" : "items-start"}`}
					entering={APPEAR}
					exiting={DISAPPEAR}
					key={key}
					// Held on the station's side only, as the width is a guess.
					style={
						isBefore
							? { right: window.width - x - width, top: y }
							: { left: x, top: y }
					}
				>
					<Text
						className="text-foreground font-body tracking-[-0.7px]"
						maxFontSizeMultiplier={1}
						numberOfLines={1}
						style={[
							halo,
							{
								fontSize: LABEL_SIZES.time.font,
								lineHeight: LABEL_SIZES.time.height,
							},
						]}
					>
						{time}
					</Text>
					{lines.map((line) => (
						<Text
							className="text-foreground/85 font-body tracking-[-0.2px]"
							key={line}
							maxFontSizeMultiplier={1}
							numberOfLines={1}
							style={[
								halo,
								{
									fontSize: LABEL_SIZES.line.font,
									lineHeight: LABEL_SIZES.line.height,
								},
							]}
						>
							{line}
						</Text>
					))}
				</Animated.View>
			))}
		</View>
	);
}
