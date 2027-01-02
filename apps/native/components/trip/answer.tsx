/** When to leave, on which train, and when that gets in. */
import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { Pressable, Text } from "react-native";
import Animated from "react-native-reanimated";

import { Headline } from "@/components/trip/headline";
import type { TripAnswer } from "@/hooks/use-active-trip";
import { clockTime } from "@/lib/clock";
import { stationName } from "@/lib/playback/stations";
import type { Words } from "@/lib/trip/words";
import { breaksWords, duration, planWords } from "@/lib/trip/words";

interface Said {
	headline: string;
	words: Words[];
}

const say = ({ now, run, search, travel, trip }: TripAnswer): Said => {
	if (run === undefined) {
		return {
			headline: "Too late for that",
			words: [{ text: "Pick a later time." }],
		};
	}
	if (search.hasFailed) {
		return {
			headline: "Can't get trains",
			words: [{ text: "Check your network, then try again." }],
		};
	}
	if (!search.planned) {
		return { headline: "Finding trains", words: [] };
	}
	const { goal, plan } = search.planned;
	if (plan.pick === "none") {
		return {
			headline: "No trains then",
			words: [
				{
					text: plan.ruledOut
						? "Your settings rule out every one."
						: "Try another time or day.",
				},
			],
		};
	}
	const { departs } = plan.journey;
	const leaveBy = departs - (travel.minutes + plan.spare) * MINUTE_MS;
	const isNow = leaveBy <= now && now < departs;
	const guess = travel.isGuess
		? `Allows ${duration(travel.minutes)} to get to ${stationName(trip.from)}.`
		: "";
	return {
		headline: isNow ? "Leave now" : `Leave by ${clockTime(leaveBy)}`,
		words: [
			...planWords(plan, goal, search.planned.run),
			...[breaksWords(plan), guess].filter(Boolean).map((text) => ({
				text: ` ${text}`,
			})),
		],
	};
};

export function Answer({ answer }: { answer: TripAnswer }) {
	const { hasFailed, isSearching, planned, retry } = answer.search;
	const { headline, words } = say(answer);

	return (
		<Animated.View
			style={{
				// The last answer stays readable while the next is on its way. Most
				// take no time at all, so it waits before it dims.
				opacity: planned && isSearching ? 0.4 : 1,
				transitionDelay: 120,
				transitionDuration: 150,
				transitionProperty: "opacity",
			}}
		>
			<Headline>{headline}</Headline>
			<Text
				className={`text-foreground/70 font-body mt-1 text-[17px] leading-[23px] tracking-[-0.2px] ${hasFailed ? "" : "min-h-[46px]"}`}
				maxFontSizeMultiplier={1.3}
			>
				{words.map(({ isStrong, text }) =>
					isStrong ? (
						<Text className="text-foreground" key={text}>
							{text}
						</Text>
					) : (
						text
					)
				)}
			</Text>
			{hasFailed ? (
				<Pressable
					accessibilityRole="button"
					className="min-h-11 justify-center self-start active:opacity-50"
					onPress={retry}
				>
					<Text
						className="text-foreground font-body text-[17px] underline"
						maxFontSizeMultiplier={1.3}
					>
						Try again
					</Text>
				</Pressable>
			) : null}
		</Animated.View>
	);
}
