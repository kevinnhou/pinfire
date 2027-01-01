import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useThemeColor } from "heroui-native";
import type { ImageSourcePropType } from "react-native";

import { MapTabs } from "@/components/map-tabs";
import { missingStation } from "@/lib/draft";
import { useDraft } from "@/stores/draft-store";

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

// NativeTabs forwards its backgroundColor to the full-screen iOS tab.
// Keep both the native screen and its content clear of the shared map.
const transparent = { backgroundColor: "transparent" } as const;

export default function TabsLayout() {
	const themeColourAccent = useThemeColor("accent");
	const themeColourForeground = useThemeColor("foreground");
	// The panel for putting a trip together goes where the tab bar was.
	const isPlanning = useDraft(
		({ draft }) => draft !== null && missingStation(draft) === null
	);

	return (
		<MapTabs>
			<NativeTabs
				hidden={isPlanning}
				iconColor={{
					default: themeColourForeground,
					selected: themeColourAccent,
				}}
				tintColor={themeColourAccent}
				unstable_nativeProps={{ nativeContainerStyle: transparent }}
			>
				{APP_TABS.map((tab) => (
					<NativeTabs.Trigger
						contentStyle={transparent}
						key={tab.name}
						name={tab.name}
						unstable_nativeProps={{ animation: "none", style: transparent }}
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
