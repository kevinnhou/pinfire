import type { Goal, Trip, Weekday } from "@pinfire/trips/trip";
import * as Haptics from "expo-haptics";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TripAnswer } from "@/components/trip/trip-answer";
import { TripForm } from "@/components/trip/trip-form";
import { useCurrentPosition } from "@/hooks/use-current-position";
import { useMinute } from "@/hooks/use-minute";
import { usePlan } from "@/hooks/use-plan";
import { useSettled } from "@/hooks/use-settled";
import { useTravelTime } from "@/hooks/use-travel-time";
import { isStation } from "@/lib/playback/stations";
import { stationsWords } from "@/lib/trip/words";
import { currentRun } from "@/lib/trips";
import { saveTrip, useTrips } from "@/stores/trips-store";

/** Long enough to tap a few times before it searches again. */
const SETTLE_MS = 350;

const FIRST_TIME: { days: Weekday[]; goal: Goal } = {
	days: [1, 2, 3, 4, 5],
	goal: { kind: "arrive-by", time: 9 * 60 },
};

interface EditorProps {
	/** The trip being changed, if it isn't a new one. */
	id?: string;
	trip: Trip;
}

function TripEditor({ id, trip: { from, to, ...first } }: EditorProps) {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const headerHeight = useHeaderHeight();
	const now = useMinute();
	const [when, setWhen] = useState({ days: first.days, goal: first.goal });
	const [usual, setUsual] = useState(first.usual);
	const settled = useSettled(when, SETTLE_MS);

	const search = usePlan(
		{ from, goal: settled.goal, to, usual },
		currentRun(settled, now)
	);
	const { current } = useCurrentPosition({ canAsk: false });
	const plan = search.planned?.plan;
	const travel = useTravelTime(
		from,
		plan && plan.pick !== "none" ? plan.journey.departs : undefined,
		current.status === "found" ? current.position : undefined
	);

	const save = () => {
		const isSaved = saveTrip({
			...when,
			from,
			id: id ?? String(Date.now()),
			to,
			usual,
		});
		if (isSaved) {
			Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
			router.dismissTo("/");
		}
	};

	return (
		<>
			<Stack.Screen options={{ title: stationsWords({ from, to }) }} />
			<TripAnswer
				from={from}
				header={<View style={{ height: headerHeight }} />}
				search={{
					...search,
					isSearching: search.isSearching || settled !== when,
				}}
				travel={travel}
			>
				<View
					className="gap-3 px-3"
					style={{ paddingBottom: Math.max(insets.bottom, 16) }}
				>
					<TripForm
						days={when.days}
						goal={when.goal}
						onDays={(days) => setWhen((last) => ({ ...last, days }))}
						onGoal={(next) =>
							setWhen((last) => ({ ...last, goal: next(last.goal) }))
						}
						onUsual={setUsual}
						planned={search.hasFailed ? undefined : search.planned}
					/>
					<Pressable
						accessibilityRole="button"
						className="bg-accent min-h-14 items-center justify-center rounded-full active:opacity-70"
						onPress={save}
					>
						<Text
							className="text-accent-foreground font-body text-[19px]"
							maxFontSizeMultiplier={1.4}
						>
							{id ? "Save" : "Add trip"}
						</Text>
					</Pressable>
				</View>
			</TripAnswer>
		</>
	);
}

/** When to leave for a trip, and everything about it to change. */
export default function PlanScreen() {
	const { from, id, to } = useLocalSearchParams<{
		from?: string;
		id?: string;
		to?: string;
	}>();
	const saved = useTrips((s) => s.trips.find((trip) => trip.id === id));

	if (saved) {
		return <TripEditor id={id} trip={saved} />;
	}
	// A link from outside the app can have anything in it.
	if (from && to && from !== to && isStation(from) && isStation(to)) {
		return <TripEditor trip={{ ...FIRST_TIME, from, to }} />;
	}
	return <Redirect href="/" />;
}
