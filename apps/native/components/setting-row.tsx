/** The rows of the settings page: a list of choices, a number and a switch. */
import * as Haptics from "expo-haptics";
import { Switch, useThemeColor } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import type { ReactNode } from "react";
import type { AccessibilityActionEvent } from "react-native";
import { Pressable, Text, View } from "react-native";

interface RowProps {
	/** What it does, when the name isn't enough. */
	detail?: string;
	label: string;
}

function Words({ detail, label }: RowProps) {
	return (
		<View className="min-w-40 flex-1 gap-0.5">
			<Text className="text-foreground font-body text-[17px]">{label}</Text>
			{detail ? (
				<Text className="text-foreground/70 font-body text-[14px] leading-[19px]">
					{detail}
				</Text>
			) : null}
		</View>
	);
}

/** Wraps the control under the words when the text is large. */
function Row({ children, ...words }: RowProps & { children: ReactNode }) {
	return (
		<View className="min-h-16 flex-row flex-wrap items-center gap-x-4 gap-y-3 py-3">
			<Words {...words} />
			{children}
		</View>
	);
}

interface ChoiceProps<T extends string> extends RowProps {
	onChange: (value: T) => void;
	options: readonly { label: string; value: T }[];
	value: T;
}

export function ChoiceSetting<T extends string>({
	onChange,
	options,
	value,
	...words
}: ChoiceProps<T>) {
	return (
		<View className="gap-3 py-3">
			<Words {...words} />
			<View
				accessibilityLabel={words.label}
				accessibilityRole="radiogroup"
				className="bg-surface-secondary flex-row flex-wrap rounded-2xl p-1"
			>
				{options.map((option) => {
					const isPicked = option.value === value;
					return (
						<Pressable
							accessibilityRole="radio"
							accessibilityState={{ checked: isPicked }}
							className={`min-h-11 grow items-center justify-center rounded-xl px-3 ${isPicked ? "bg-accent" : "active:opacity-50"}`}
							key={option.value}
							onPress={() => {
								if (!isPicked) {
									Haptics.selectionAsync();
									onChange(option.value);
								}
							}}
						>
							<Text
								className={`font-body text-[16px] ${isPicked ? "text-accent-foreground" : "text-foreground"}`}
							>
								{option.label}
							</Text>
						</Pressable>
					);
				})}
			</View>
		</View>
	);
}

interface StepProps {
	icon: LucideIcon;
	isAtEnd: boolean;
	onPress: () => void;
}

function Step({ icon: Icon, isAtEnd, onPress }: StepProps) {
	const ink = useThemeColor("foreground");

	return (
		<Pressable
			className={`size-11 items-center justify-center ${isAtEnd ? "opacity-25" : "active:opacity-50"}`}
			disabled={isAtEnd}
			onPress={onPress}
		>
			<Icon color={ink} size={18} strokeWidth={1.75} />
		</Pressable>
	);
}

interface MinutesProps extends RowProps {
	/** In order, from the least. */
	choices: readonly number[];
	/** What to show in place of 0. */
	none?: string;
	onChange: (value: number) => void;
	value: number;
}

export function MinutesSetting({
	choices,
	none,
	onChange,
	value,
	...words
}: MinutesProps) {
	const shown = value === 0 && none ? none : `${value} min`;
	const place = choices.indexOf(value);
	const step = (by: -1 | 1) => {
		const next = choices[place + by];
		if (next !== undefined) {
			Haptics.selectionAsync();
			onChange(next);
		}
	};

	return (
		<Row {...words}>
			{/* One control to VoiceOver, changed by swiping up or down. */}
			<View
				accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
				accessibilityLabel={words.label}
				accessibilityRole="adjustable"
				accessibilityValue={{ text: shown }}
				accessible
				className="bg-surface-secondary flex-row items-center rounded-2xl"
				onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) =>
					step(nativeEvent.actionName === "increment" ? 1 : -1)
				}
			>
				<Step icon={Minus} isAtEnd={place <= 0} onPress={() => step(-1)} />
				<Text className="text-foreground font-data min-w-16 text-center text-[16px]">
					{shown}
				</Text>
				<Step
					icon={Plus}
					isAtEnd={place >= choices.length - 1}
					onPress={() => step(1)}
				/>
			</View>
		</Row>
	);
}

interface SwitchProps extends RowProps {
	onChange: (value: boolean) => void;
	value: boolean;
}

export function SwitchSetting({ onChange, value, ...words }: SwitchProps) {
	return (
		<Row {...words}>
			<Switch
				accessibilityLabel={words.label}
				hitSlop={10}
				isSelected={value}
				onSelectedChange={onChange}
			/>
		</Row>
	);
}
