import { Text, View } from "react-native";
import type { DerivedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import type { StationLabel } from "@/lib/playback/labels";
import { NAMES_ZOOM } from "@/lib/playback/map-track";
import { clamp } from "@/lib/playback/maths";
import type { Scene } from "@/lib/playback/scene";

const WIDTH = 180;
const HEIGHT = 24;

/** Names a station close in, clear of its trains. Further out, the map does. */
export function StationName({
	label: { at, name, offset, staysFrom },
	scene,
}: {
	label: StationLabel;
	scene: DerivedValue<Scene>;
}) {
	const style = useAnimatedStyle(() => {
		const { map, seconds, zoom } = scene.get();
		const hasStayed = staysFrom !== undefined && seconds >= staysFrom;
		return {
			opacity: hasStayed ? 1 : clamp((zoom - NAMES_ZOOM) / 0.4, 0, 1),
			transform: [
				{ translateX: at[0] * map.scale + map.x + offset[0] - WIDTH / 2 },
				{ translateY: at[1] * map.scale + map.y + offset[1] - HEIGHT / 2 },
			],
		};
	});
	return (
		<Animated.View
			className="absolute top-0 left-0 items-center"
			style={[{ width: WIDTH }, style]}
		>
			<View className="bg-surface/80 rounded-[10px] px-[7px]">
				<Text
					className="text-foreground font-body text-[17px] tracking-[-0.25px]"
					maxFontSizeMultiplier={1.2}
					style={{ lineHeight: HEIGHT }}
				>
					{name}
				</Text>
			</View>
		</Animated.View>
	);
}
