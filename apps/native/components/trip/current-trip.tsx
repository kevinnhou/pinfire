/** Pulse with a trip: when to leave for the one that comes up next. */
import { useRouter } from "expo-router";
import { Menu, useThemeColor } from "heroui-native";
import { ChevronDown } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_CLEARANCE, useTabLocation } from "@/components/map-sheet";
import { TripAnswer } from "@/components/trip/trip-answer";
import { usePlan } from "@/hooks/use-plan";
import { useTravelTime } from "@/hooks/use-travel-time";
import { tripWords } from "@/lib/trip/words";
import type { SavedTrip } from "@/lib/trips";

interface MenuProps {
	id: string;
	/** Such as "Tomorrow, Martin Place by 9:00". */
	name: string;
}

function TripMenu({ id, name }: MenuProps) {
	const router = useRouter();
	const ink = useThemeColor("foreground");
	const choices = [
		{
			label: "Change this trip",
			onPress: () => router.push({ params: { id }, pathname: "/trip/plan" }),
		},
		{ label: "Add another trip", onPress: () => router.push("/trip/to") },
	];

	return (
		<Menu>
			<Menu.Trigger asChild>
				<Pressable
					accessibilityLabel={name}
					accessibilityRole="button"
					className="min-h-11 shrink flex-row items-center gap-1 active:opacity-50"
				>
					<Text
						className="text-foreground/70 font-body shrink text-[17px]"
						maxFontSizeMultiplier={1.3}
						numberOfLines={1}
					>
						{name}
					</Text>
					<ChevronDown color={ink} size={17} strokeWidth={1.75} />
				</Pressable>
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Overlay />
				<Menu.Content align="start" placement="bottom" presentation="popover">
					{choices.map(({ label, onPress }) => (
						<Menu.Item key={label} onPress={onPress}>
							<Menu.ItemTitle className="font-body text-[18px]">
								{label}
							</Menu.ItemTitle>
						</Menu.Item>
					))}
				</Menu.Content>
			</Menu.Portal>
		</Menu>
	);
}

interface Props {
	/** Puts the name of a screen or trip beside the way to Settings. */
	header: (title: ReactNode) => ReactNode;
	now: number;
	/** When it's for. */
	run: number;
	trip: SavedTrip;
}

export function CurrentTrip({ header, now, run, trip }: Props) {
	const insets = useSafeAreaInsets();
	const { current } = useTabLocation();
	const search = usePlan(trip, run);
	const plan = search.planned?.plan;
	const travel = useTravelTime(
		trip.from,
		plan && plan.pick !== "none" ? plan.journey.departs : undefined,
		current.status === "found" ? current.position : undefined
	);

	return (
		<TripAnswer
			from={trip.from}
			header={header(
				<TripMenu id={trip.id} name={tripWords(trip, run, now)} />
			)}
			isFull
			search={search}
			travel={travel}
		>
			<View style={{ height: insets.bottom + TAB_BAR_CLEARANCE }} />
		</TripAnswer>
	);
}
