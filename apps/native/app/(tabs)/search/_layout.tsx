import { Stack } from "expo-router";

/**
 * The header is only there to hold the search field, which iOS draws in the tab
 * bar. Nothing of it shows over the map.
 */
export default function SearchStackLayout() {
	return (
		<Stack
			screenOptions={{
				contentStyle: { backgroundColor: "transparent" },
				headerShadowVisible: false,
				headerTitle: "",
				headerTransparent: true,
				scrollEdgeEffects: { top: "hidden" },
			}}
			unstable_nativeProps={{
				nativeContainerStyle: { backgroundColor: "transparent" },
			}}
		/>
	);
}
