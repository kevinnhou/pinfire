/** Pulse with a trip: when to leave for the one that comes up next. */
import { useRouter } from "expo-router";
import { Menu, useThemeColor } from "heroui-native";
import { ChevronDown } from "lucide-react-native";
import type { ReactNode } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_CLEARANCE, useTabLocation } from "@/components/map-sheet";
import { TripAnswer } from "@/components/trip/trip-answer";
import { usePlan } from "@/hooks/use-plan";
import { useTravelTime } from "@/hooks/use-travel-time";
import { stationsWords, tripWords } from "@/lib/trip/words";
import type { DueTrip, SavedTrip } from "@/lib/trips";
import { deleteTrip, pickTrip } from "@/stores/trips-store";

const askToDelete = (trip: SavedTrip) =>
	Alert.alert("Delete this trip?", stationsWords(trip), [
		{ style: "cancel", text: "Cancel" },
		{
			onPress: () => deleteTrip(trip.id),
			style: "destructive",
			text: "Delete",
		},
	]);

interface MenuProps {
	now: number;
	others: DueTrip[];
	shown: DueTrip;
}

/** The trip's name, such as "Tomorrow, Martin Place by 9:00", and what to do with it. */
function TripMenu({ now, others, shown: { run, trip } }: MenuProps) {
	const router = useRouter();
	const ink = useThemeColor("foreground");
	const name = tripWords(trip, run, now);
	const choices = [
		...others.map((other) => ({
			key: other.trip.id,
			label: tripWords(other.trip, other.run, now),
			onPress: () => pickTrip(other.trip.id),
		})),
		{
			key: "change",
			label: "Change this trip",
			onPress: () =>
				router.push({ params: { id: trip.id }, pathname: "/trip/plan" }),
		},
		{
			key: "add",
			label: "Add another trip",
			onPress: () => router.push("/trip/to"),
		},
		{
			key: "delete",
			label: "Delete this trip",
			onPress: () => askToDelete(trip),
			variant: "danger" as const,
		},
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
					{choices.map(({ key, label, ...item }) => (
						<Menu.Item key={key} {...item}>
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
	/** The rest of their trips, to switch to. */
	others: DueTrip[];
	shown: DueTrip;
}

export function CurrentTrip({ header, now, others, shown }: Props) {
	const { run, trip } = shown;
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
			header={header(<TripMenu now={now} others={others} shown={shown} />)}
			isFull
			search={search}
			travel={travel}
		>
			<View style={{ height: insets.bottom + TAB_BAR_CLEARANCE }} />
		</TripAnswer>
	);
}
