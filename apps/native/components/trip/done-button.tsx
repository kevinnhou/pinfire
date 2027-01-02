import { Pressable, Text } from "react-native";

export function DoneButton({ onPress }: { onPress: () => void }) {
	return (
		<Pressable
			accessibilityRole="button"
			className="min-h-11 items-center justify-center pl-3 active:opacity-50"
			hitSlop={{ right: 12 }}
			onPress={onPress}
		>
			<Text
				className="text-foreground font-body text-[18px]"
				maxFontSizeMultiplier={1.2}
			>
				Done
			</Text>
		</Pressable>
	);
}
