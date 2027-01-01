/** A row that opens to show its choices underneath. */
import { useThemeColor } from "heroui-native";
import { ChevronDown } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";

/** Everything that moves as a row opens moves together. */
export const FOLDING = LinearTransition.duration(300).easing(
	Easing.bezier(0.23, 1, 0.32, 1)
);
const APPEAR = FadeIn.duration(220).delay(60);
const DISAPPEAR = FadeOut.duration(90);

interface Props {
	children: ReactNode;
	isOpen: boolean;
	label: string;
	onToggle: () => void;
	/** Left out while there's nothing to open. */
	value?: string;
}

export function Fold({ children, isOpen, label, onToggle, value }: Props) {
	const ink = useThemeColor("foreground");

	return (
		<Animated.View
			className="border-separator overflow-hidden border-t"
			layout={FOLDING}
		>
			<Pressable
				accessibilityLabel={value ? `${label}, ${value}` : label}
				accessibilityRole="button"
				accessibilityState={{ disabled: !value, expanded: isOpen }}
				className="min-h-[54px] flex-row items-center justify-between gap-4 px-[18px] active:opacity-50"
				disabled={!value}
				onPress={onToggle}
			>
				<Text
					className="text-foreground font-body text-[18px]"
					maxFontSizeMultiplier={1.4}
				>
					{label}
				</Text>
				{value ? (
					<View className="shrink flex-row items-center gap-1.5">
						<Text
							className="text-foreground/70 font-body shrink text-[18px]"
							maxFontSizeMultiplier={1.4}
							numberOfLines={1}
						>
							{value}
						</Text>
						<Animated.View
							style={{
								transform: [{ rotate: isOpen ? "180deg" : "0deg" }],
								transitionDuration: 250,
								transitionProperty: "transform",
							}}
						>
							<ChevronDown color={ink} size={19} strokeWidth={1.75} />
						</Animated.View>
					</View>
				) : null}
			</Pressable>
			{isOpen && value ? (
				<Animated.View entering={APPEAR} exiting={DISAPPEAR}>
					{children}
				</Animated.View>
			) : null}
		</Animated.View>
	);
}
