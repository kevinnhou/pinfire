/**
 * A train on the map, and its time beside it. They're plain views that only ever
 * move, so nothing is redrawn as it plays.
 */

import { Text, View } from "react-native";
import type { DerivedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useUniwind } from "uniwind";

import { clockTime } from "@/lib/clock";
import { lineColour, missedColour } from "@/lib/playback/overlay";
import type { Scene } from "@/lib/playback/scene";
import { CARS, TRAIN_HEIGHT, TRAIN_LENGTH } from "@/lib/playback/scene";
import type { Train } from "@/lib/playback/timeline";

interface Props {
	index: number;
	scene: DerivedValue<Scene>;
	train: Train;
}

/** Each car is drawn at its largest and made smaller, which stays sharp. */
const CAR_LENGTH = TRAIN_LENGTH.near / CARS;
/** The outline that lifts a train off its line. */
const OUTLINE = 2.5;
const CAR_HEIGHT = TRAIN_HEIGHT.near + OUTLINE * 2;
const CAR_NUMBERS = Array.from({ length: CARS }, (_, car) => car);

function Car({
	car,
	colour,
	index,
	scene,
}: Omit<Props, "train"> & { car: number; colour: string }) {
	const style = useAnimatedStyle(() => {
		const { cars, height, length, opacity } = scene.get().trains[index];
		const place = cars.at(car);
		if (!place) {
			return { opacity: 0 };
		}
		return {
			opacity,
			transform: [
				{ translateX: place.x - CAR_LENGTH / 2 },
				{ translateY: place.y - CAR_HEIGHT / 2 },
				{ rotate: `${place.angle}rad` },
				{ scaleX: length / TRAIN_LENGTH.near },
				{ scaleY: height / TRAIN_HEIGHT.near },
			],
		};
	});
	const round = (isEnd: boolean, outline: number) =>
		isEnd ? TRAIN_HEIGHT.near / 2 + outline : 1.5;
	const corners = (outline: number) => ({
		borderBottomLeftRadius: round(car === 0, outline),
		borderBottomRightRadius: round(car === CARS - 1, outline),
		borderTopLeftRadius: round(car === 0, outline),
		borderTopRightRadius: round(car === CARS - 1, outline),
	});
	return (
		<Animated.View
			className="bg-surface absolute top-0 left-0"
			style={[
				corners(OUTLINE),
				{
					height: CAR_HEIGHT,
					paddingHorizontal: 0.75,
					paddingVertical: OUTLINE,
					width: CAR_LENGTH,
				},
				style,
			]}
		>
			<View
				className="flex-1"
				style={[corners(0), { backgroundColor: colour }]}
			/>
		</Animated.View>
	);
}

export function TrainCars({ index, scene, train }: Props) {
	const { theme } = useUniwind();
	const shade = theme === "dark" ? "dark" : "light";
	const colour = train.isMissed
		? missedColour(shade)
		: lineColour(train.ride.line, shade);
	return CAR_NUMBERS.map((car) => (
		<Car car={car} colour={colour} index={index} key={car} scene={scene} />
	));
}

const TIME = { height: 28, width: 54 };

export function TrainTime({ index, scene, train }: Props) {
	const style = useAnimatedStyle(() => {
		const { opacity, x, y } = scene.get().trains[index].tag;
		return {
			opacity,
			transform: [
				{ translateX: x - TIME.width / 2 },
				{ translateY: y - TIME.height / 2 },
			],
		};
	});
	return (
		<Animated.View
			className={`absolute top-0 left-0 items-center justify-center rounded-full ${train.isMissed ? "bg-surface-secondary" : "bg-foreground"}`}
			style={[TIME, style]}
		>
			<Text
				className={`font-body text-[15px] tracking-[-0.2px] ${train.isMissed ? "text-foreground/70" : "text-surface"}`}
				maxFontSizeMultiplier={1.2}
			>
				{clockTime(train.ride.departs)}
			</Text>
		</Animated.View>
	);
}
