import { View } from "react-native";

/** Apple Maps has no web version, and the app only ships on phones. */
export function RouteMap() {
	return <View className="bg-default absolute inset-0" />;
}
