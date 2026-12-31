import "@/global.css";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { HeroUINativeProvider } from "heroui-native";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { LogBox } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useUniwind } from "uniwind";

import { FONTS } from "@/lib/fonts";
import { useAppThemeStore } from "@/stores/theme-store";

// Harmless noise from the bottom sheet on Reanimated 4.6 and later:
// https://github.com/gorhom/react-native-bottom-sheet/issues/2785
LogBox.ignoreLogs(["[Reanimated] Dependencies should only be used on the web"]);

export const unstable_settings = {
	anchor: "(tabs)",
};

function AppTheme({ children }: { children: ReactNode }) {
	const { theme } = useUniwind();
	const syncTheme = useAppThemeStore((s) => s._syncTheme);

	useEffect(() => {
		syncTheme(theme as "light" | "dark");
	}, [theme, syncTheme]);

	return <>{children}</>;
}

function StackLayout() {
	return (
		<Stack screenOptions={{}}>
			<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
		</Stack>
	);
}

export default function Layout() {
	const [hasFonts, fontError] = useFonts(FONTS);
	if (fontError) {
		throw fontError;
	}
	// The files ship with the app, so this is a moment at launch.
	if (!hasFonts) {
		return null;
	}

	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<KeyboardProvider>
				<AppTheme>
					<HeroUINativeProvider>
						<StackLayout />
					</HeroUINativeProvider>
				</AppTheme>
			</KeyboardProvider>
		</GestureHandlerRootView>
	);
}
