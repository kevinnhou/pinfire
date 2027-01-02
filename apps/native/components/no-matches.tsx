import { useThemeColor } from "heroui-native";
import SearchX from "lucide-react-native/icons/search-x";
import { Text, View } from "react-native";

export function NoMatches() {
	const muted = useThemeColor("muted");

	return (
		<View className="items-center gap-3 py-8">
			<SearchX color={muted} size={36} strokeWidth={1.5} />
			<Text className="text-foreground font-body text-[20px]">
				No stations found
			</Text>
		</View>
	);
}
