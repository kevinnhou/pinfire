import { ScrollView, View } from "react-native";

import { DataCredit } from "@/components/data-credit";
import {
	ChoiceSetting,
	MinutesSetting,
	SwitchSetting,
} from "@/components/setting-row";
import { MINUTES, TRAVEL_TIME } from "@/lib/settings";
import { useSettings } from "@/stores/settings-store";

const TRAVEL = [
	{ label: "Walk", value: "walk" },
	{ label: "Drive", value: "drive" },
	{ label: "Set a time", value: "set" },
] as const;

const PLAYBACK_SPEED = [
	{ label: "Slower", value: "slower" },
	{ label: "Normal", value: "normal" },
	{ label: "Faster", value: "faster" },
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
						{...TRAVEL_TIME}
						onChange={(travelTime) => change({ travelTime })}
						value={settings.travelTime}
					/>
				) : null}
				{MINUTES.map(({ name, ...setting }) => (
					<MinutesSetting
						{...setting}
						key={name}
						onChange={(value) => change({ [name]: value })}
						value={settings[name]}
					/>
				))}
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
					detail="How fast your trip plays on the map"
					label="Playback speed"
					onChange={(playbackSpeed) => change({ playbackSpeed })}
					options={PLAYBACK_SPEED}
					value={settings.playbackSpeed}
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
