import { Link } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Settings } from "lucide-react-native";
import { Pressable } from "react-native";

import { EmptyTab } from "@/components/empty-tab";

function SettingsLink() {
	const ink = useThemeColor("foreground");

	return (
		<Link asChild href="/settings">
			<Pressable
				accessibilityLabel="Settings"
				accessibilityRole="button"
				className="-mr-2.5 size-11 items-center justify-center active:opacity-50"
			>
				<Settings color={ink} size={22} strokeWidth={1.5} />
			</Pressable>
		</Link>
	);
}

const settingsLink = <SettingsLink />;

export default function PulseScreen() {
	return <EmptyTab action={settingsLink} title="Pulse" />;
}
