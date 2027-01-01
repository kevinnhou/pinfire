import { useEffect } from "react";
import { View } from "react-native";

/** Apple Maps has no web version, and the app only ships on phones. */
export function PlaybackMap({ onReady }: { onReady: () => void }) {
	useEffect(onReady, [onReady]);
	return <View className="bg-default absolute inset-0" />;
}
