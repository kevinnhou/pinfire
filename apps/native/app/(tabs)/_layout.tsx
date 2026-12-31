import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useThemeColor } from "heroui-native";
import type { ImageSourcePropType } from "react-native";

import { MapTabs } from "@/components/map-sheet";

interface TabImageIcon {
	label: string;
	name: string;
	src: ImageSourcePropType;
}

interface TabSymbolIcon {
	label: string;
	md: "search";
	name: string;
	role: "search";
	sf: "magnifyingglass";
}

const APP_TABS = [
	{
		label: "Pulse",
		name: "index",
		src: require("../../assets/tab-icons/lucide-pulse.png"),
	},
	{
		label: "Social",
		name: "social",
		src: require("../../assets/tab-icons/lucide-social.png"),
	},
	{
		label: "Insights",
		name: "insights",
		src: require("../../assets/tab-icons/lucide-insights.png"),
	},
	{
		label: "Search",
		name: "search",
		role: "search",
		md: "search",
		sf: "magnifyingglass",
	},
] as const satisfies readonly (TabImageIcon | TabSymbolIcon)[];

export default function TabsLayout() {
	const themeColourAccent = useThemeColor("accent");
	const themeColourForeground = useThemeColor("foreground");
	const themeColourBackground = useThemeColor("background");

	return (
		<MapTabs>
			<NativeTabs
				backgroundColor={themeColourBackground}
				iconColor={{
					default: themeColourForeground,
					selected: themeColourAccent,
				}}
				tintColor={themeColourAccent}
				unstable_nativeProps={{
					nativeContainerStyle: { backgroundColor: "transparent" },
				}}
			>
				{APP_TABS.map((tab) => (
					<NativeTabs.Trigger
						contentStyle={{ backgroundColor: "transparent" }}
						key={tab.name}
						name={tab.name}
						unstable_nativeProps={{ animation: "none" }}
						{...("role" in tab ? { role: tab.role } : {})}
					>
						{/* Icons only. The hidden label still names the tab for VoiceOver. */}
						{/* biome-ignore lint/a11y/noLabelWithoutControl: native tab title, not an HTML label */}
						<NativeTabs.Trigger.Label hidden>
							{tab.label}
						</NativeTabs.Trigger.Label>
						{"src" in tab ? (
							<NativeTabs.Trigger.Icon
								renderingMode="template"
								selectedColor={themeColourAccent}
								src={tab.src}
							/>
						) : (
							<NativeTabs.Trigger.Icon
								md={tab.md}
								selectedColor={themeColourAccent}
								sf={tab.sf}
							/>
						)}
					</NativeTabs.Trigger>
				))}
			</NativeTabs>
		</MapTabs>
	);
}
