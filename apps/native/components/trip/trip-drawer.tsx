/** Pulse with a trip: when to leave, then what else they can do with it. */
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import ArrowRightLeft from "lucide-react-native/icons/arrow-right-left";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { Alert, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_CLEARANCE } from "@/components/drawer";
import { Answer } from "@/components/trip/answer";
import type { TripAnswer } from "@/hooks/use-active-trip";
import { missWords, stationsWords, tripWords } from "@/lib/trip/words";
import type { DueTrip, SavedTrip } from "@/lib/trips";
import { changeTrip } from "@/stores/draft-store";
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

interface ActionProps {
	icon: LucideIcon;
	/** In red, as there's no way back. */
	isDanger?: boolean;
	label: string;
	onPress: () => void;
}

function Action({ icon: Icon, isDanger, label, onPress }: ActionProps) {
	const ink = useThemeColor(isDanger ? "danger" : "foreground");

	return (
		<Pressable
			accessibilityRole="button"
			className="border-separator min-h-[54px] flex-row items-center gap-3.5 border-t active:opacity-50"
			onPress={onPress}
		>
			<Icon color={ink} size={20} strokeWidth={1.5} />
			<Text
				className="font-body shrink text-[18px]"
				maxFontSizeMultiplier={1.4}
				style={{ color: ink }}
			>
				{label}
			</Text>
		</Pressable>
	);
}

interface Props {
	answer: TripAnswer;
	/** The rest of their trips, to switch to. */
	others: DueTrip[];
	shown: DueTrip;
}

export function TripDrawer({ answer, others, shown: { run, trip } }: Props) {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { now, search } = answer;
	const { planned } = search;
	const plan = planned?.plan;

	return (
		<BottomSheetScrollView
			contentContainerStyle={{
				paddingBottom: insets.bottom + TAB_BAR_CLEARANCE,
				paddingHorizontal: 20,
			}}
			showsVerticalScrollIndicator={false}
		>
			<Text
				className="text-foreground/70 font-body mb-1 text-[17px] leading-[22px]"
				maxFontSizeMultiplier={1.3}
			>
				{tripWords(trip, run, now)}
			</Text>
			<Answer answer={answer} />
			{planned && plan && plan.pick !== "none" ? (
				<Text
					className="text-foreground/70 font-body mt-1 text-[17px] leading-[23px] tracking-[-0.2px]"
					maxFontSizeMultiplier={1.3}
				>
					{missWords(plan, planned.when.goal, planned.run)}
				</Text>
			) : null}
			<View className="mt-5">
				{others.map((other) => (
					<Action
						icon={ArrowRightLeft}
						key={other.trip.id}
						label={tripWords(other.trip, other.run, now)}
						onPress={() => pickTrip(other.trip.id)}
					/>
				))}
				<Action
					icon={Plus}
					label="Add another trip"
					onPress={() => router.navigate("/search")}
				/>
				<Action
					icon={Pencil}
					label="Change this trip"
					onPress={() => changeTrip(trip)}
				/>
				<Action
					icon={Trash2}
					isDanger
					label="Delete this trip"
					onPress={() => askToDelete(trip)}
				/>
			</View>
		</BottomSheetScrollView>
	);
}
