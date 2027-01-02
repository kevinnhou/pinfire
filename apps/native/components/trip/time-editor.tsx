/** The moment a trip is for, on the wheel riders know from the alarm clock. */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import type { Journey } from "@pinfire/trips/journey";
import type { Goal, Weekday, When } from "@pinfire/trips/trip";
import { nextRun } from "@pinfire/trips/trip";
import * as Haptics from "expo-haptics";
import { useThemeColor } from "heroui-native";
import Repeat from "lucide-react-native/icons/repeat";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useUniwind } from "uniwind";
import { DoneButton } from "@/components/trip/done-button";
import { movedTo, swapped, toggleDay, toggleRepeat } from "@/lib/draft";
import { DAY_NAMES, GOAL_NAMES, WEEK } from "@/lib/trip/words";

/** As wide as iOS draws it. */
const WHEEL_WIDTH = 320;
const KINDS = ["arrive-by", "depart-around"] as const;

interface KindProps {
	kind: Goal["kind"];
	onSwap: () => void;
}

function KindSwitch({ kind, onSwap }: KindProps) {
	return (
		<View
			accessibilityRole="radiogroup"
			className="bg-surface-secondary flex-row rounded-full p-1"
		>
			{KINDS.map((option) => {
				const isPicked = option === kind;
				return (
					<Pressable
						accessibilityRole="radio"
						accessibilityState={{ checked: isPicked }}
						className={`min-h-9 items-center justify-center rounded-full px-3.5 ${isPicked ? "bg-accent" : "active:opacity-50"}`}
						disabled={isPicked}
						hitSlop={{ bottom: 4, top: 4 }}
						key={option}
						onPress={onSwap}
					>
						<Text
							className={`font-body text-[16px] ${isPicked ? "text-accent-foreground" : "text-foreground"}`}
							maxFontSizeMultiplier={1.1}
						>
							{GOAL_NAMES[option]}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

interface RepeatProps {
	onChange: (when: When) => void;
	run: number;
	when: When;
}

/** Most trips are a one-off, so the days stay away until they're wanted. */
function RepeatRow({ onChange, run, when }: RepeatProps) {
	const ink = useThemeColor("foreground");
	const change = (next: When) => {
		Haptics.selectionAsync();
		onChange(next);
	};
	const isWeekly = "days" in when;

	return (
		<View className="min-h-11 flex-row items-center justify-between">
			<Pressable
				accessibilityLabel="Repeat every week"
				accessibilityRole="switch"
				accessibilityState={{ checked: isWeekly }}
				className="min-h-11 flex-row items-center gap-2 pr-2 active:opacity-50"
				onPress={() => change(toggleRepeat(when, run))}
			>
				<Repeat
					color={ink}
					opacity={isWeekly ? 1 : 0.7}
					size={18}
					strokeWidth={1.75}
				/>
				{isWeekly ? null : (
					<Text
						className="text-foreground/70 font-body text-[16px]"
						maxFontSizeMultiplier={1.3}
					>
						Repeat every week
					</Text>
				)}
			</Pressable>
			{isWeekly
				? WEEK.map((day: Weekday) => {
						const isOn = when.days.includes(day);
						return (
							<Pressable
								accessibilityLabel={DAY_NAMES[day]}
								accessibilityRole="checkbox"
								accessibilityState={{ checked: isOn }}
								className={`size-9 items-center justify-center rounded-full active:opacity-60 ${isOn ? "bg-accent" : "bg-surface-secondary"}`}
								hitSlop={4}
								key={day}
								onPress={() => change(toggleDay(when, day, run))}
							>
								<Text
									className={`font-body text-[15px] ${isOn ? "text-accent-foreground" : "text-foreground"}`}
									maxFontSizeMultiplier={1.2}
								>
									{DAY_NAMES[day][0]}
								</Text>
							</Pressable>
						);
					})
				: null}
		</View>
	);
}

interface Props {
	/** The train that fits the time, to work out the other kind of goal from. */
	journey?: Journey;
	now: number;
	onChange: (when: When) => void;
	onDone: () => void;
	/** Nothing once the time has passed. */
	run: number | undefined;
	when: When;
}

export function TimeEditor({
	journey,
	now,
	onChange,
	onDone,
	run,
	when,
}: Props) {
	const { theme } = useUniwind();
	// Looking from long ago still finds a single day that has passed.
	const moment = run ?? nextRun(when, 0) ?? now;
	/** Swapping back gives the rider the time they had. */
	const [other, setOther] = useState<When | null>(null);
	const swap = () => {
		Haptics.selectionAsync();
		onChange(other ?? swapped(when, moment, journey));
		setOther(when);
	};
	const change = (next: When) => {
		setOther(null);
		onChange(next);
	};
	const isWeekly = "days" in when;

	return (
		<View className="flex-1 justify-between">
			<View className="flex-row items-center justify-between gap-3">
				<KindSwitch kind={when.goal.kind} onSwap={swap} />
				<DoneButton onPress={onDone} />
			</View>
			<DateTimePicker
				display="spinner"
				// The day goes away with the wheel it has, so it starts afresh.
				key={isWeekly ? "weekly" : "once"}
				minimumDate={isWeekly ? undefined : new Date(now)}
				mode={isWeekly ? "time" : "datetime"}
				onValueChange={(_, date) => change(movedTo(when, date.getTime()))}
				// It would sit to the left of a wider space.
				style={{ alignSelf: "center", width: WHEEL_WIDTH }}
				themeVariant={theme === "dark" ? "dark" : "light"}
				timeZoneName="Australia/Sydney"
				value={new Date(moment)}
			/>
			<RepeatRow onChange={change} run={moment} when={when} />
		</View>
	);
}
