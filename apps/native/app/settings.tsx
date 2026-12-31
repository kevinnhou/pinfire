import { ScrollView, View } from "react-native";

import { DataCredit } from "@/components/data-credit";
import {
	ChoiceSetting,
	MinutesSetting,
	SwitchSetting,
} from "@/components/setting-row";
import { MINUTES } from "@/lib/settings";
import { useSettings } from "@/stores/settings-store";

const TRAVEL = [
	{ label: "Walk", value: "walk" },
	{ label: "Drive", value: "drive" },
	{ label: "Set a time", value: "set" },
] as const;

const APPEARANCE = [
	{ label: "System", value: "system" },
	{ label: "Light", value: "light" },
	{ label: "Dark", value: "dark" },
] as const;

/** Every setting in one plain list. Groups come once the product settles. */
export default function SettingsScreen() {
	const { change, ...settings } = useSettings();

	return (
		<ScrollView
			className="bg-surface"
			contentContainerClassName="px-5 pt-2 pb-safe"
			contentInsetAdjustmentBehavior="automatic"
		>
			<View className="divide-separator divide-y">
				<ChoiceSetting
					detail={
						settings.travel === "set"
							? undefined
							: "Walk and Drive send your location to Apple Maps to work out the time. It never goes to PINFIRE's server."
					}
					label="Getting to your station"
					onChange={(travel) => change({ travel })}
					options={TRAVEL}
					value={settings.travel}
				/>
				{settings.travel === "set" ? (
					<MinutesSetting
						label="Time to your station"
						onChange={(travelTime) => change({ travelTime })}
						range={MINUTES.travelTime}
						value={settings.travelTime}
					/>
				) : null}
				<MinutesSetting
					detail="How long before your train you want to be there"
					label="Reach the station early"
					onChange={(earliness) => change({ earliness })}
					range={MINUTES.earliness}
					value={settings.earliness}
				/>
				<MinutesSetting
					detail="The least you need between trains"
					label="Time to change"
					onChange={(shortestChange) => change({ shortestChange })}
					range={MINUTES.shortestChange}
					value={settings.shortestChange}
				/>
				<MinutesSetting
					detail="The longest walk to change at another station, such as Gadigal to Town Hall"
					label="Walk between stations"
					none="Never"
					onChange={(longestWalk) => change({ longestWalk })}
					range={MINUTES.longestWalk}
					value={settings.longestWalk}
				/>
				<SwitchSetting
					detail="Central Coast, Blue Mountains and South Coast lines"
					label="Intercity trains"
					onChange={(intercity) => change({ intercity })}
					value={settings.intercity}
				/>
				<SwitchSetting
					detail="Tell me even when I don't need to do anything"
					label="Small delays"
					onChange={(smallDelays) => change({ smallDelays })}
					value={settings.smallDelays}
				/>
				<ChoiceSetting
					label="Appearance"
					onChange={(appearance) => change({ appearance })}
					options={APPEARANCE}
					value={settings.appearance}
				/>
			</View>
			<DataCredit />
		</ScrollView>
	);
}
