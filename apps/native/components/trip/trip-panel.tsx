/**
 * A trip being put together, in the drawer's place under the map. Opening a row
 * gives it the whole panel, so the map above never moves.
 */
import type { When } from "@pinfire/trips/trip";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
	Easing,
	FadeIn,
	FadeOut,
	SlideInDown,
	SlideOutDown,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Answer } from "@/components/trip/answer";
import { TimeEditor } from "@/components/trip/time-editor";
import { TrainList } from "@/components/trip/train-list";
import type { TripAnswer } from "@/hooks/use-active-trip";
import { minuteOfDay } from "@/lib/clock";
import type { Draft } from "@/lib/draft";
import { stationName } from "@/lib/playback/stations";
import { GOAL_NAMES, pickWords, whenWords } from "@/lib/trip/words";
import { changeDraft, clearStation, endDraft } from "@/stores/draft-store";
import { saveTrip } from "@/stores/trips-store";

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
/** After the drawer has started on its way out. */
const RISE = SlideInDown.duration(380).delay(90).easing(EASE_SHEET);
const SINK = SlideOutDown.duration(260).easing(EASE_SHEET);
const APPEAR = FadeIn.duration(180).delay(40);
const DISAPPEAR = FadeOut.duration(90);

/** About how tall it is, until it has been measured. */
export const PANEL_HEIGHT = 384;

interface StationProps {
	id: string;
	onPress: () => void;
}

/** One end of the trip. Tapping it picks another. */
function Station({ id, onPress }: StationProps) {
	const name = stationName(id);

	return (
		<Pressable
			accessibilityHint="Picks another station"
			accessibilityLabel={name}
			accessibilityRole="button"
			className="min-h-11 shrink justify-center active:opacity-50"
			onPress={onPress}
		>
			<Text
				className="text-foreground font-body text-[18px] tracking-[-0.3px] underline decoration-dotted"
				maxFontSizeMultiplier={1.2}
				numberOfLines={1}
			>
				{name}
			</Text>
		</Pressable>
	);
}

interface RowProps {
	isDisabled?: boolean;
	label: string;
	onPress: () => void;
	/** Left out while there's nothing to open. */
	value?: string;
}

function Row({ isDisabled = false, label, onPress, value }: RowProps) {
	const ink = useThemeColor("foreground");

	return (
		<Pressable
			accessibilityLabel={value ? `${label}, ${value}` : label}
			accessibilityRole="button"
			accessibilityState={{ disabled: isDisabled }}
			className="min-h-[54px] flex-row items-center justify-between gap-4 px-[18px] active:opacity-50"
			disabled={isDisabled}
			onPress={onPress}
		>
			<Text
				className="text-foreground/70 font-body text-[17px]"
				maxFontSizeMultiplier={1.3}
			>
				{label}
			</Text>
			{value ? (
				<View className="shrink flex-row items-center gap-1">
					<Text
						className="text-foreground font-body shrink text-[18px] tracking-[-0.3px]"
						maxFontSizeMultiplier={1.3}
						numberOfLines={1}
					>
						{value}
					</Text>
					<ChevronRight
						color={ink}
						opacity={0.6}
						size={19}
						strokeWidth={1.75}
					/>
				</View>
			) : null}
		</Pressable>
	);
}

interface Props {
	answer: TripAnswer;
	draft: Draft;
	onHeight: (height: number) => void;
}

export function TripPanel({
	answer: { now, run, search, trip },
	answer,
	draft: { id, when },
	onHeight,
}: Props) {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const ink = useThemeColor("foreground");
	const [open, setOpen] = useState<"time" | "train" | null>(null);
	const close = () => setOpen(null);

	const { planned } = search;
	const plan =
		planned && planned.plan.pick !== "none" ? planned.plan : undefined;
	// The last answer stays up while the next is found. Its trains are only right
	// for the time they were found for.
	const canPick =
		plan !== undefined && planned?.goal === trip.goal && planned.run === run;
	if (open === "train" && !canPick) {
		setOpen(null);
	}

	const pickAgain = (station: "from" | "to") => () => {
		clearStation(station);
		router.navigate("/search");
	};
	const changeWhen = (next: When) =>
		// Another time is a new question, so it gets a new answer.
		changeDraft({ usual: undefined, when: next });
	const save = () => {
		const shown = plan && !search.isSearching ? plan.journey : undefined;
		const isSaved = saveTrip({
			...trip,
			id: id ?? String(Date.now()),
			// On one day, the train they've just seen is the train they're taking.
			usual:
				trip.usual ??
				("date" in trip && shown ? minuteOfDay(shown.departs) : undefined),
		});
		if (isSaved) {
			Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
			endDraft();
		}
	};

	return (
		<Animated.View
			className="bg-surface absolute inset-x-1.5 bottom-0 rounded-t-[28px] px-3.5 pt-2.5"
			entering={RISE}
			exiting={SINK}
			onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
			style={{
				borderCurve: "continuous",
				boxShadow: "0 -2px 16px rgba(0, 0, 0, 0.12)",
				paddingBottom: Math.max(insets.bottom, 16),
			}}
		>
			<View>
				{/* Stays in place under an open row, which keeps the panel's height. */}
				<Animated.View
					accessibilityElementsHidden={open !== null}
					importantForAccessibility={open ? "no-hide-descendants" : "auto"}
					pointerEvents={open ? "none" : "auto"}
					style={{
						opacity: open ? 0 : 1,
						transitionDuration: open ? 90 : 180,
						transitionProperty: "opacity",
					}}
				>
					<View className="flex-row items-center justify-between pl-1.5">
						<View className="shrink flex-row items-center gap-1.5">
							<Station id={trip.from} onPress={pickAgain("from")} />
							<Text
								className="text-foreground/70 font-body text-[18px]"
								maxFontSizeMultiplier={1.2}
							>
								to
							</Text>
							<Station id={trip.to} onPress={pickAgain("to")} />
						</View>
						<Pressable
							accessibilityLabel="Cancel"
							accessibilityRole="button"
							className="size-11 items-center justify-center active:opacity-50"
							onPress={endDraft}
						>
							<X color={ink} size={22} strokeWidth={1.75} />
						</Pressable>
					</View>
					<View className="min-h-[121px] px-1.5">
						<Answer answer={answer} />
					</View>
					<View
						className="bg-surface-secondary mt-3 overflow-hidden rounded-[22px]"
						style={{ borderCurve: "continuous" }}
					>
						<Row
							label={GOAL_NAMES[when.goal.kind]}
							onPress={() => setOpen("time")}
							value={whenWords(when, run ?? now, now)}
						/>
						<View className="bg-separator h-px" />
						<Row
							isDisabled={!canPick}
							label="Train"
							onPress={() => setOpen("train")}
							value={plan && pickWords(plan)}
						/>
					</View>
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ disabled: run === undefined }}
						className={`bg-accent mt-3 min-h-14 items-center justify-center rounded-full ${run === undefined ? "opacity-30" : "active:opacity-70"}`}
						disabled={run === undefined}
						onPress={save}
					>
						<Text
							className="text-accent-foreground font-body text-[19px]"
							maxFontSizeMultiplier={1.4}
						>
							{id ? "Save" : "Add trip"}
						</Text>
					</Pressable>
				</Animated.View>
				{open ? (
					<Animated.View
						className="absolute inset-0 px-1.5"
						entering={APPEAR}
						exiting={DISAPPEAR}
					>
						{open === "train" && planned && plan ? (
							<TrainList
								onDone={close}
								onPick={({ departs }, isSuggested) => {
									changeDraft({
										usual: isSuggested ? undefined : minuteOfDay(departs),
									});
									close();
								}}
								plan={plan}
								planned={planned}
							/>
						) : (
							<TimeEditor
								journey={plan?.journey}
								now={now}
								onChange={changeWhen}
								onDone={close}
								run={run}
								when={when}
							/>
						)}
					</Animated.View>
				) : null}
			</View>
		</Animated.View>
	);
}
