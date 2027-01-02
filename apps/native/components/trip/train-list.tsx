/** The trains around the one they're on. Tapping one makes it theirs. */

import { ridesOf } from "@pinfire/trips/journey";
import * as Haptics from "expo-haptics";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useUniwind } from "uniwind";
import { DoneButton } from "@/components/trip/done-button";
import { lineColour } from "@/lib/playback/overlay";
import type { Found } from "@/lib/trip/answer";
import { hasLeft } from "@/lib/trip/leave";
import type { Option } from "@/lib/trip/options";
import type { Plan } from "@/lib/trip/plan";
import { trainKey } from "@/lib/trip/plan";
import {
	arrivalWords,
	missWords,
	rideWords,
	trainTime,
} from "@/lib/trip/words";

interface RowProps {
	arrival: string;
	isPicked: boolean;
	isSuggested: boolean;
	/** What missing it means, for the one they're on. */
	miss?: string;
	onPress: () => void;
	option: Option;
}

function TrainRow({
	arrival,
	isPicked,
	isSuggested,
	miss,
	onPress,
	option,
}: RowProps) {
	const { theme } = useUniwind();
	const time = trainTime(option);
	const ride = rideWords(option);

	return (
		<Pressable
			accessibilityLabel={[
				`The ${time}`,
				isSuggested ? "suggested" : "",
				arrival,
				ride,
				miss,
			]
				.filter(Boolean)
				.join(", ")}
			accessibilityRole="button"
			accessibilityState={{ selected: isPicked }}
			className={`min-h-[62px] flex-row items-center gap-2.5 overflow-hidden rounded-[18px] py-2.5 pr-3.5 pl-[18px] active:opacity-60 ${isPicked ? "bg-surface-secondary" : ""}`}
			onPress={onPress}
			style={{ borderCurve: "continuous" }}
		>
			{/* Its lines, each as long as the ride on it. */}
			<View className="absolute inset-y-2.5 left-1.5 w-1 overflow-hidden rounded-full">
				{ridesOf(option.legs).map(({ arrives, departs, line }) => (
					<View
						key={departs}
						style={{
							backgroundColor: lineColour(
								line,
								theme === "dark" ? "dark" : "light"
							),
							flexGrow: arrives - departs,
						}}
					/>
				))}
			</View>
			<View className="min-w-[78px]">
				<Text
					className="text-foreground font-body text-[26px] leading-[30px] tracking-[-1px]"
					maxFontSizeMultiplier={1.15}
				>
					{time}
				</Text>
				{isSuggested ? (
					<Text
						className="text-foreground/70 font-body text-[13px] leading-[16px]"
						maxFontSizeMultiplier={1.15}
					>
						Suggested
					</Text>
				) : null}
			</View>
			<View className="flex-1">
				<Text
					className="text-foreground font-body text-[16px] leading-[21px]"
					maxFontSizeMultiplier={1.2}
				>
					{arrival}
				</Text>
				<Text
					className="text-foreground/70 font-body text-[14px] leading-[19px]"
					maxFontSizeMultiplier={1.2}
				>
					{ride}
				</Text>
				{miss ? (
					<Text
						className="text-foreground/70 font-body text-[14px] leading-[19px]"
						maxFontSizeMultiplier={1.2}
					>
						{miss}
					</Text>
				) : null}
			</View>
		</Pressable>
	);
}

interface Props {
	found: Found;
	now: number;
	onDone: () => void;
	onPick: (option: Option, isSuggested: boolean) => void;
	plan: Plan;
}

export function TrainList({
	found: { run, trip },
	now,
	onDone,
	onPick,
	plan,
}: Props) {
	const { goal } = trip.when;
	const suggested = plan.suggested && trainKey(plan.suggested);
	// Some can go while it can't check again.
	const trains = plan.trains.filter(
		(option) => option === plan.journey || !hasLeft(option, now)
	);

	return (
		<View className="flex-1">
			<View className="flex-row items-center justify-between">
				<Text
					accessibilityRole="header"
					className="text-foreground font-body text-[20px] tracking-[-0.4px]"
					maxFontSizeMultiplier={1.2}
				>
					Which train?
				</Text>
				<DoneButton onPress={onDone} />
			</View>
			<ScrollView className="-mx-2 flex-1" showsVerticalScrollIndicator={false}>
				{trains.map((option) => {
					const key = trainKey(option);
					const isPicked = option === plan.journey;
					const isSuggested = key === suggested;
					return (
						<TrainRow
							arrival={arrivalWords(option, goal, run)}
							isPicked={isPicked}
							isSuggested={isSuggested}
							key={key}
							miss={isPicked ? missWords(plan, goal, run, now) : undefined}
							onPress={() => {
								Haptics.selectionAsync();
								onPick(option, isSuggested);
							}}
							option={option}
						/>
					);
				})}
			</ScrollView>
		</View>
	);
}
