/** The time a trip is for, and whether that's when to be there or to leave. */
import type { Goal } from "@pinfire/trips/trip";
import * as Haptics from "expo-haptics";
import { useThemeColor } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import { ChevronsUpDown, Minus, Plus } from "lucide-react-native";
import { useEffect, useRef } from "react";
import type { AccessibilityActionEvent } from "react-native";
import { Pressable, Text, View } from "react-native";

import { pickedTime } from "@/lib/trip/words";

const DAY_MINUTES = 24 * 60;
const STEP_MINUTES = 5;
/** Held down, it goes from quarter hour to quarter hour. */
const FAST_MINUTES = 15;
const HOLD_MS = 350;
const FAST_EVERY_MS = 120;

const wrap = (minutes: number) => (minutes + DAY_MINUTES) % DAY_MINUTES;
const nextQuarter = (time: number, by: -1 | 1) =>
	(by > 0
		? Math.floor(time / FAST_MINUTES) + 1
		: Math.ceil(time / FAST_MINUTES) - 1) * FAST_MINUTES;

interface StepProps {
	by: -1 | 1;
	icon: LucideIcon;
	onChange: (next: (time: number) => number) => void;
}

function Step({ by, icon: Icon, onChange }: StepProps) {
	const ink = useThemeColor("foreground");
	const timer = useRef<ReturnType<typeof setInterval>>(undefined);
	const stop = () => clearInterval(timer.current);
	useEffect(() => () => clearInterval(timer.current), []);

	const change = (next: (time: number) => number) => {
		Haptics.selectionAsync();
		onChange((time) => wrap(next(time)));
	};

	return (
		<Pressable
			className="size-11 items-center justify-center active:opacity-50"
			delayLongPress={HOLD_MS}
			onLongPress={() => {
				stop();
				timer.current = setInterval(
					() => change((time) => nextQuarter(time, by)),
					FAST_EVERY_MS
				);
			}}
			onPress={() => change((time) => time + by * STEP_MINUTES)}
			onPressOut={stop}
		>
			<Icon color={ink} size={20} strokeWidth={1.75} />
		</Pressable>
	);
}

interface Props {
	goal: Goal;
	onSwap: () => void;
	onTime: StepProps["onChange"];
}

export function TimeRow({ goal: { kind, time }, onSwap, onTime }: Props) {
	const ink = useThemeColor("foreground");
	const label = kind === "arrive-by" ? "Be there by" : "Leave around";

	return (
		<View className="min-h-[54px] flex-row items-center justify-between pr-2 pl-[18px]">
			<Pressable
				accessibilityHint="Changes between when to be there and when to leave"
				accessibilityLabel={label}
				accessibilityRole="button"
				className="min-h-11 flex-row items-center gap-1.5 active:opacity-50"
				onPress={onSwap}
			>
				<Text
					className="text-foreground font-body text-[18px]"
					maxFontSizeMultiplier={1.3}
				>
					{label}
				</Text>
				<ChevronsUpDown color={ink} size={16} strokeWidth={1.75} />
			</Pressable>
			{/* One control to VoiceOver, changed by swiping up or down. */}
			<View
				accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
				accessibilityLabel={label}
				accessibilityRole="adjustable"
				accessibilityValue={{ text: pickedTime(time) }}
				accessible
				className="flex-row items-center"
				onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) => {
					const by = nativeEvent.actionName === "increment" ? 1 : -1;
					onTime((last) => wrap(last + by * STEP_MINUTES));
				}}
			>
				<Step by={-1} icon={Minus} onChange={onTime} />
				<Text
					className="text-foreground font-body min-w-[88px] text-center text-[20px] tracking-[-0.5px]"
					maxFontSizeMultiplier={1.2}
				>
					{pickedTime(time)}
				</Text>
				<Step by={1} icon={Plus} onChange={onTime} />
			</View>
		</View>
	);
}
