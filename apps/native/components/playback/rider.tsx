/** The rider on the map, and where they go on foot. */
import { View } from "react-native";
import type { DerivedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import type { Spot } from "@/lib/playback/map-space";
import { along, lengthOf } from "@/lib/playback/map-space";
import { clamp, mix } from "@/lib/playback/maths";
import type { Scene } from "@/lib/playback/scene";

interface SceneProps {
	scene: DerivedValue<Scene>;
}

const RIDER = 23;

/** A dot that shrinks to fit on a train while they're on it. */
export function Rider({ scene }: SceneProps) {
	const style = useAnimatedStyle(() => {
		const { rider, zoom } = scene.get();
		const aboard = 0.42 + clamp((zoom - 13) / 2, 0, 1) * 0.12;
		return {
			opacity: rider.opacity,
			transform: [
				{ translateX: rider.x - RIDER / 2 },
				{ translateY: rider.y - RIDER / 2 },
				{ scale: mix(1, aboard, rider.aboard) },
			],
		};
	});
	return (
		<Animated.View
			className="bg-foreground border-surface absolute top-0 left-0 rounded-full border-[3px]"
			style={[{ height: RIDER, width: RIDER }, style]}
		/>
	);
}

const REACH = 300;

/**
 * How far off the rider could still be as they walk to the station. The app
 * doesn't know where they start, so it closes in from all round.
 */
export function Reach({ at, scene }: SceneProps & { at: Spot }) {
	const style = useAnimatedStyle(() => {
		const { map, reach } = scene.get();
		return {
			opacity: Math.min(1, reach / 24),
			transform: [
				{ translateX: at[0] * map.scale + map.x - REACH / 2 },
				{ translateY: at[1] * map.scale + map.y - REACH / 2 },
				{ scale: (reach * 2) / REACH },
			],
		};
	});
	return (
		<Animated.View
			className="border-foreground absolute top-0 left-0 overflow-hidden rounded-full border-2"
			style={[{ height: REACH, width: REACH }, style]}
		>
			<View className="bg-foreground flex-1 opacity-10" />
		</Animated.View>
	);
}

const DOT = 4.5;
const DOTS = 15;
const SHARES = Array.from({ length: DOTS }, (_, i) => i / (DOTS - 1));

function Dot({
	at,
	scene,
	walk,
}: SceneProps & { at: Spot /** How long it is. */; walk: number }) {
	const style = useAnimatedStyle(() => {
		const { map } = scene.get();
		return {
			// From further out, the rider alone would cover it.
			opacity: clamp((walk * map.scale - RIDER) / RIDER, 0, 1),
			transform: [
				{ translateX: at[0] * map.scale + map.x - DOT / 2 },
				{ translateY: at[1] * map.scale + map.y - DOT / 2 },
			],
		};
	});
	return (
		<Animated.View
			className="bg-foreground absolute top-0 left-0 rounded-full"
			style={[{ height: DOT, width: DOT }, style]}
		/>
	);
}

/** A walk between two stations, as a line of dots. */
export function WalkPath({ path, scene }: SceneProps & { path: Spot[] }) {
	const walk = lengthOf(path);
	return SHARES.map((share) => (
		<Dot at={along(path, share)} key={share} scene={scene} walk={walk} />
	));
}
