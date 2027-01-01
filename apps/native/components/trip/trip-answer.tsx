/** When to leave and on which train, over a map of the way there. */
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import type { ReactNode } from "react";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Headline } from "@/components/trip/headline";
import { TripRoute } from "@/components/trip/trip-route";
import type { PlanSearch } from "@/hooks/use-plan";
import type { TravelTime } from "@/hooks/use-travel-time";
import { clockTime } from "@/lib/clock";
import { stationName } from "@/lib/playback/stations";
import type { Window } from "@/lib/trip/labels";
import type { Words } from "@/lib/trip/words";
import { duration, planWords } from "@/lib/trip/words";

interface Said {
	lines: readonly [string, string];
	words: Words[];
}

const say = (
	{ hasFailed, planned }: PlanSearch,
	{ isGuess, minutes }: TravelTime,
	from: string
): Said => {
	if (hasFailed) {
		return {
			lines: ["Can't get", "the trains"],
			words: [{ text: "Check your connection, then try again." }],
		};
	}
	if (!planned) {
		return { lines: ["Finding", "your train"], words: [] };
	}
	const { goal, plan, run } = planned;
	if (plan.pick === "none") {
		return {
			lines: ["No trains", "then"],
			words: [
				{
					text: plan.ruledOut
						? "Your settings rule out every one."
						: "Try another time or day.",
				},
			],
		};
	}
	const { journey, spare } = plan;
	return {
		lines: [
			"Leave by",
			clockTime(journey.departs - (minutes + spare) * MINUTE_MS),
		],
		words: [
			...planWords(plan, goal, run),
			...(isGuess
				? [
						{
							text: ` Allows ${duration(minutes)} to get to ${stationName(from)}.`,
						},
					]
				: []),
		],
	};
};

interface Props {
	/** Under the map. */
	children?: ReactNode;
	/** TfNSW stop ID. */
	from: string;
	/** Above the headline. */
	header: ReactNode;
	/** With platforms and tight changes on the map. */
	isFull?: boolean;
	search: PlanSearch;
	travel: TravelTime;
}

export function TripAnswer({
	children,
	from,
	header,
	isFull = false,
	search,
	travel,
}: Props) {
	const [window, setWindow] = useState<Window>();
	const { hasFailed, isSearching, planned, retry } = search;
	const { lines, words } = say(search, travel, from);
	const plan = hasFailed ? undefined : planned?.plan;

	return (
		<View className="bg-surface flex-1">
			{window && plan && plan.pick !== "none" ? (
				<TripRoute isFull={isFull} journey={plan.journey} window={window} />
			) : null}
			{/* Only scrolls when large text or a small phone leaves too little room. */}
			<ScrollView
				alwaysBounceVertical={false}
				contentContainerClassName="grow"
				contentInsetAdjustmentBehavior="never"
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				<View className="surface-from-top pb-9">
					{header}
					<Animated.View
						className="px-6 pt-2.5"
						style={{
							// The last answer stays readable while the next is on its way.
							opacity: planned && isSearching ? 0.4 : 1,
							transitionDuration: 150,
							transitionProperty: "opacity",
						}}
					>
						<Headline lines={lines} />
						<Text
							className="text-foreground/70 font-body mt-3.5 min-h-[58px] text-[22px] leading-[29px] tracking-[-0.5px]"
							maxFontSizeMultiplier={1.3}
						>
							{words.map(({ isStrong, text }) =>
								isStrong ? (
									<Text className="text-foreground" key={text}>
										{text}
									</Text>
								) : (
									text
								)
							)}
						</Text>
						{hasFailed ? (
							<Pressable
								accessibilityRole="button"
								className="min-h-11 justify-center self-start active:opacity-50"
								onPress={retry}
							>
								<Text className="text-foreground font-body text-[22px] tracking-[-0.5px] underline">
									Try again
								</Text>
							</Pressable>
						) : null}
					</Animated.View>
				</View>
				<View
					className="min-h-28 flex-1"
					onLayout={({ nativeEvent: { layout } }) =>
						setWindow({
							bottom: layout.y + layout.height,
							top: layout.y,
							width: layout.width,
						})
					}
				/>
				{children}
			</ScrollView>
		</View>
	);
}
