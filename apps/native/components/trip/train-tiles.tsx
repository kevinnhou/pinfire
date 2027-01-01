/** The trains around the one they're on. Tapping one makes it theirs. */
import type { Goal } from "@pinfire/trips/trip";
import * as Haptics from "expo-haptics";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useUniwind } from "uniwind";

import { minuteOf } from "@/lib/clock";
import { ridesOf } from "@/lib/journey";
import { lineColour } from "@/lib/playback/overlay";
import type { Option } from "@/lib/trip/plan";
import { arrivalWords, trainTime } from "@/lib/trip/words";

const WIDTH = 104;
const GAP = 8;
const EDGE = 14;

interface TileProps {
	goal: Goal;
	isPicked: boolean;
	onPress: () => void;
	option: Option;
	run: number;
}

function Tile({ goal, isPicked, onPress, option, run }: TileProps) {
	const { theme } = useUniwind();
	// A picked tile is in the other theme's colours.
	const isDark = (theme === "dark") !== isPicked;
	const time = trainTime(option);
	const arrival = arrivalWords(option, goal, run);

	return (
		<Pressable
			accessibilityLabel={`The ${time}. ${arrival}`}
			accessibilityRole="button"
			accessibilityState={{ selected: isPicked }}
			className={`min-h-[84px] justify-center overflow-hidden rounded-[18px] py-3 pr-2 pl-[22px] active:opacity-60 ${isPicked ? "bg-accent" : "bg-separator"}`}
			onPress={onPress}
			style={{ borderCurve: "continuous", width: WIDTH }}
		>
			{/* Its lines, each as long as the ride on it. */}
			<View className="absolute inset-y-0 left-0 w-2.5">
				{ridesOf(option.legs).map(({ arrives, departs, line }) => (
					<View
						key={departs}
						style={{
							backgroundColor: lineColour(line, isDark ? "dark" : "light"),
							flexGrow: arrives - departs,
						}}
					/>
				))}
			</View>
			<Text
				className={`font-body text-[25px] leading-[30px] tracking-[-1px] ${isPicked ? "text-accent-foreground" : "text-foreground"}`}
				maxFontSizeMultiplier={1.15}
			>
				{time}
			</Text>
			<Text
				className={`font-body text-[14px] leading-[19px] opacity-75 ${isPicked ? "text-accent-foreground" : "text-foreground"}`}
				maxFontSizeMultiplier={1.15}
				numberOfLines={1}
			>
				{arrival}
			</Text>
		</Pressable>
	);
}

interface Props {
	goal: Goal;
	onPick: (option: Option) => void;
	picked: Option;
	run: number;
	trains: readonly Option[];
}

export function TrainTiles({ goal, onPick, picked, run, trains }: Props) {
	const isPicked = ({ departs }: Option) =>
		minuteOf(departs) === minuteOf(picked.departs);
	// Opens with the picked one second from the left, where it can be seen.
	const before = Math.max(0, trains.findIndex(isPicked) - 1);

	return (
		<ScrollView
			contentContainerStyle={{ gap: GAP, paddingHorizontal: EDGE }}
			contentOffset={{ x: before * (WIDTH + GAP), y: 0 }}
			horizontal
			showsHorizontalScrollIndicator={false}
		>
			{trains.map((option) => (
				<Tile
					goal={goal}
					isPicked={isPicked(option)}
					key={option.departs}
					onPress={() => {
						Haptics.selectionAsync();
						onPick(option);
					}}
					option={option}
					run={run}
				/>
			))}
		</ScrollView>
	);
}
