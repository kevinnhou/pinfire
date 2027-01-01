import { Link } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Settings } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlainTab } from "@/components/map-sheet";
import { CurrentTrip } from "@/components/trip/current-trip";
import { FirstTrip } from "@/components/trip/first-trip";
import { useMinute } from "@/hooks/use-minute";
import { inOrder, shownTrip } from "@/lib/trips";
import { usePicked, useTrips } from "@/stores/trips-store";

function Header({ children }: { children: ReactNode }) {
	const ink = useThemeColor("foreground");
	const insets = useSafeAreaInsets();

	return (
		<View
			className="flex-row items-center justify-between gap-3 pr-3 pl-6"
			style={{ paddingTop: insets.top }}
		>
			{children}
			<Link asChild href="/settings">
				<Pressable
					accessibilityLabel="Settings"
					accessibilityRole="button"
					className="size-11 items-center justify-center active:opacity-50"
				>
					<Settings color={ink} size={22} strokeWidth={1.5} />
				</Pressable>
			</Link>
		</View>
	);
}

const header = (title: ReactNode) => <Header>{title}</Header>;

export default function PulseScreen() {
	const now = useMinute();
	const due = inOrder(
		useTrips((s) => s.trips),
		now
	);
	const shown = shownTrip(
		due,
		usePicked((s) => s.picked)
	);

	return (
		<PlainTab>
			{shown ? (
				<CurrentTrip
					header={header}
					// Another trip starts from nothing, not from the last one's train.
					key={shown.trip.id}
					now={now}
					others={due.filter((trip) => trip !== shown)}
					shown={shown}
				/>
			) : (
				<FirstTrip
					header={header(
						<Text
							className="text-foreground/70 font-body text-[17px]"
							maxFontSizeMultiplier={1.3}
						>
							Pulse
						</Text>
					)}
				/>
			)}
		</PlainTab>
	);
}
