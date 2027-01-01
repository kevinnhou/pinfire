import type { Weekday } from "@pinfire/trips/trip";
import * as Haptics from "expo-haptics";
import { Pressable, Text, View } from "react-native";

import { DAY_NAMES, WEEK } from "@/lib/trip/words";

interface Props {
	days: readonly Weekday[];
	onChange: (days: Weekday[]) => void;
}

/** The days a trip runs. The last one left can't be turned off. */
export function DayRow({ days, onChange }: Props) {
	const toggle = (day: Weekday) => {
		const next = days.includes(day)
			? days.filter((other) => other !== day)
			: [...days, day];
		if (next.length > 0) {
			Haptics.selectionAsync();
			onChange(next);
		}
	};

	return (
		<View className="flex-row justify-between px-3.5 pt-0.5 pb-3.5">
			{WEEK.map((day) => {
				const isOn = days.includes(day);
				return (
					<Pressable
						accessibilityLabel={DAY_NAMES[day]}
						accessibilityRole="checkbox"
						accessibilityState={{ checked: isOn }}
						className={`size-11 items-center justify-center rounded-full active:opacity-60 ${isOn ? "bg-accent" : "bg-separator"}`}
						key={day}
						onPress={() => toggle(day)}
					>
						<Text
							className={`font-body text-[17px] ${isOn ? "text-accent-foreground" : "text-foreground"}`}
							maxFontSizeMultiplier={1.2}
						>
							{DAY_NAMES[day][0]}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}
