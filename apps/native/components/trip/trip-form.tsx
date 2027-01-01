/** Everything about a trip that can change, under its answer. */
import type { Goal, Weekday } from "@pinfire/trips/trip";
import { useState } from "react";
import { Text } from "react-native";
import Animated from "react-native-reanimated";

import { DayRow } from "@/components/trip/day-row";
import { FOLDING, Fold } from "@/components/trip/fold";
import { TimeRow } from "@/components/trip/time-row";
import { TrainTiles } from "@/components/trip/train-tiles";
import type { Planned } from "@/hooks/use-plan";
import { minuteOfDay } from "@/lib/clock";
import { breaksWords, daysWords, missWords, pickWords } from "@/lib/trip/words";

const DAY_MINUTES = 24 * 60;
/** People say "around ten past", but "by quarter past". */
const ROUNDING = { around: 5, by: 15 };

/** The other kind of goal that fits the same train. */
const swapped = ({ kind, time }: Goal, planned?: Planned): Goal => {
	const plan = planned?.plan;
	const journey = plan && plan.pick !== "none" ? plan.journey : undefined;
	if (kind === "arrive-by") {
		const leaves = journey ? minuteOfDay(journey.departs) : time;
		return {
			kind: "depart-around",
			time:
				(Math.round(leaves / ROUNDING.around) * ROUNDING.around) % DAY_MINUTES,
		};
	}
	const arrives = journey ? minuteOfDay(journey.arrives) : time;
	return {
		kind: "arrive-by",
		time: (Math.ceil(arrives / ROUNDING.by) * ROUNDING.by) % DAY_MINUTES,
	};
};

interface Props {
	days: readonly Weekday[];
	goal: Goal;
	onDays: (days: Weekday[]) => void;
	onGoal: (next: (goal: Goal) => Goal) => void;
	/** In minutes after midnight, or nothing to go back to the safe one. */
	onUsual: (usual: number | undefined) => void;
	/** Left out when there's no answer to show. */
	planned?: Planned;
}

export function TripForm({
	days,
	goal,
	onDays,
	onGoal,
	onUsual,
	planned,
}: Props) {
	const [open, setOpen] = useState<"days" | "train">();
	const toggle = (row: "days" | "train") => () =>
		setOpen((last) => (last === row ? undefined : row));
	/** Swapping back gives the rider the time they had. */
	const [other, setOther] = useState<Goal | null>(null);
	const swap = () => {
		onGoal(() => other ?? swapped(goal, planned));
		setOther(goal);
	};
	const plan = planned?.plan;

	return (
		<Animated.View
			className="bg-surface-secondary overflow-hidden rounded-[26px]"
			layout={FOLDING}
			style={{ borderCurve: "continuous" }}
		>
			<Animated.View layout={FOLDING}>
				<TimeRow
					goal={goal}
					onSwap={swap}
					onTime={(next) =>
						onGoal((last) => ({ ...last, time: next(last.time) }))
					}
				/>
			</Animated.View>
			<Fold
				isOpen={open === "days"}
				label="Days"
				onToggle={toggle("days")}
				value={daysWords(days)}
			>
				<DayRow days={days} onChange={onDays} />
			</Fold>
			<Fold
				isOpen={open === "train"}
				label="Train"
				onToggle={toggle("train")}
				value={plan && plan.pick !== "none" ? pickWords(plan) : undefined}
			>
				{planned && plan && plan.pick !== "none" ? (
					<>
						<TrainTiles
							goal={planned.goal}
							onPick={({ departs }) => {
								const minute = minuteOfDay(departs);
								const isTheirs =
									plan.pick === "usual" &&
									minute === minuteOfDay(plan.journey.departs);
								onUsual(isTheirs ? undefined : minute);
							}}
							picked={plan.journey}
							run={planned.run}
							trains={plan.trains}
						/>
						<Text
							className="text-foreground/70 font-body min-h-[69px] px-[18px] pt-2.5 pb-4 text-[16px] leading-[22px]"
							maxFontSizeMultiplier={1.3}
						>
							{[
								missWords(plan, planned.goal, planned.run),
								breaksWords(plan),
								plan.pick === "usual"
									? "Tap it again to go back to the safe one."
									: "Always catch the same train? Tap it.",
							]
								.filter(Boolean)
								.join(" ")}
						</Text>
					</>
				) : null}
			</Fold>
		</Animated.View>
	);
}
