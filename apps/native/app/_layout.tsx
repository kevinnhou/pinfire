import "@/global.css";
import { useFonts } from "expo-font";
import { Stack, useRouter } from "expo-router";
import { HeroUINativeProvider, useThemeColor } from "heroui-native";
import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { LogBox, Pressable } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { Uniwind, useUniwind } from "uniwind";

import { FONTS } from "@/lib/fonts";
import { useSettings } from "@/stores/settings-store";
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
	const appearance = useSettings((s) => s.appearance);

	useEffect(() => {
		Uniwind.setTheme(appearance);
	}, [appearance]);

	useEffect(() => {
		syncTheme(theme as "light" | "dark");
	}, [theme, syncTheme]);

	return <>{children}</>;
}

function CloseButton() {
	const router = useRouter();
	const ink = useThemeColor("foreground");

	return (
		<Pressable
			accessibilityLabel="Close"
			accessibilityRole="button"
			className="size-11 items-center justify-center active:opacity-50"
			onPress={() => router.dismissTo("/")}
		>
			<X color={ink} size={22} strokeWidth={1.5} />
		</Pressable>
	);
}

function StackLayout() {
	const ink = useThemeColor("foreground");
	const surface = useThemeColor("surface");

	return (
		<Stack
			screenOptions={{
				headerShadowVisible: false,
				headerStyle: { backgroundColor: surface },
				headerTintColor: ink,
				headerTitleStyle: { fontFamily: "PinfireBody" },
			}}
		>
			<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
			<Stack.Screen
				name="settings"
				options={{
					headerLeft: CloseButton,
					presentation: "modal",
					title: "Settings",
				}}
			/>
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
