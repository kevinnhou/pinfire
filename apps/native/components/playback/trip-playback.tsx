/**
 * Plays a trip on the map, from setting off to arriving: the rider walks to the
 * station, trains come and go on their real track, and the map follows along.
 *
 * Tap to pause, and slide the line at the bottom to go back and forth.
 */
import {
	useCallback,
	useEffect,
	useEffectEvent,
	useMemo,
	useState,
} from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useDerivedValue,
	useFrameCallback,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import type { Frame } from "@/lib/playback/camera";
import type { Speed } from "@/lib/playback/playback";
import { playbackOf, SPEEDS } from "@/lib/playback/playback";
import { sceneAt } from "@/lib/playback/scene";
import type { TracedMorning } from "@/lib/playback/traced";
import { Commentary, PlaybackClock } from "./commentary";
import { PlaybackMap } from "./playback-map";
import { Reach, Rider, WalkPath } from "./rider";
import { SCRUBBER_HEIGHT, Scrubber } from "./scrubber";
import { StationName } from "./station-name";
import { TrainCars, TrainTime } from "./train";

/** Each side of the words and the scrubber. */
const GAP = 24;
/** The clock and the words, below the status bar. */
const WORDS_HEIGHT = 150;
/** How far the plain background behind them goes, fading out at the end. */
const WORDS_SHADE = 196;
const SCRUBBER_SHADE = SCRUBBER_HEIGHT + 14;
/** Start without the map if it never says it's ready. */
const LONGEST_WAIT_MS = 3000;
/** After a stall, carry on from where it was instead of skipping ahead. */
const LONGEST_FRAME_MS = 50;

interface Props {
	/** To play another one, give this a new `key`. */
	morning: TracedMorning;
	/** When it starts, pauses, carries on or ends. */
	onPlayingChange: (isPlaying: boolean) => void;
	/** How much will be covered above the scrubber once it's over. */
	panelHeight: number;
	speed: Speed;
}

export function TripPlayback({
	morning,
	onPlayingChange,
	panelHeight,
	speed,
}: Props) {
	const insets = useSafeAreaInsets();
	const { height, width } = useWindowDimensions();
	const isStill = useReducedMotion();
	const frame = useMemo<Frame>(
		() => ({
			bottom: height - insets.bottom - SCRUBBER_SHADE,
			height,
			panel: panelHeight,
			top: insets.top + WORDS_HEIGHT,
			width,
		}),
		[height, insets, panelHeight, width]
	);
	const playback = useMemo(
		() => playbackOf(morning, frame, isStill),
		[frame, isStill, morning]
	);
	const { headlines, home, labels, timeline } = playback;

	const [status, setStatus] = useState<"loading" | "paused" | "playing">(
		"loading"
	);
	const isPlaying = status === "playing";
	const seconds = useSharedValue(0);
	const scene = useDerivedValue(() => sceneAt(playback, frame, seconds.get()));

	const change = (next: "paused" | "playing") => {
		frames.setActive(next === "playing");
		setStatus(next);
		onPlayingChange(next === "playing");
	};
	const pause = () => change("paused");
	const rate = SPEEDS[speed];
	const frames = useFrameCallback(({ timeSincePreviousFrame }) => {
		const ms = Math.min(LONGEST_FRAME_MS, timeSincePreviousFrame ?? 0);
		const next = Math.min(timeline.end, seconds.get() + (ms / 1000) * rate);
		if (next === timeline.end && seconds.get() < next) {
			scheduleOnRN(pause);
		}
		seconds.set(next);
	}, false);

	const toggle = () => {
		if (isPlaying) {
			pause();
			return;
		}
		if (seconds.get() >= timeline.end) {
			seconds.set(0);
		}
		change("playing");
	};
	const skip = () => {
		seconds.set(timeline.end);
		pause();
	};

	const shade = useSharedValue(1);
	const shadeStyle = useAnimatedStyle(() => ({ opacity: shade.get() }));
	const [isReady, setIsReady] = useState(false);
	const ready = useCallback(() => setIsReady(true), []);
	useEffect(() => {
		const timer = setTimeout(ready, LONGEST_WAIT_MS);
		return () => clearTimeout(timer);
	}, [ready]);
	const start = useEffectEvent(() => {
		shade.set(withTiming(0, { duration: 350 }));
		change("playing");
	});
	useEffect(() => {
		if (isReady) {
			start();
		}
	}, [isReady]);

	return (
		<View className="bg-surface flex-1 overflow-hidden">
			<PlaybackMap
				frame={frame}
				morning={morning}
				onReady={ready}
				scene={scene}
			/>
			<Pressable
				accessibilityLabel={isPlaying ? "Pause" : "Play"}
				accessibilityRole="button"
				className="absolute inset-0"
				disabled={status === "loading"}
				onPress={toggle}
			>
				<View className="absolute inset-0" pointerEvents="none">
					<Reach at={home} scene={scene} />
					{labels.map((label) => (
						<StationName key={label.name} label={label} scene={scene} />
					))}
					{timeline.phases.map((phase) =>
						phase.kind === "walk" ? (
							<WalkPath key={phase.leg} path={phase.path} scene={scene} />
						) : null
					)}
					{timeline.trains.map((train, index) => (
						<TrainCars
							index={index}
							key={train.appears}
							scene={scene}
							train={train}
						/>
					))}
					{timeline.trains.map((train, index) => (
						<TrainTime
							index={index}
							key={train.appears}
							scene={scene}
							train={train}
						/>
					))}
					<Rider scene={scene} />
				</View>
			</Pressable>
			<Animated.View
				className="bg-surface absolute inset-0"
				pointerEvents="none"
				style={shadeStyle}
			/>
			<View
				className="surface-from-top absolute inset-x-0 top-0"
				pointerEvents="none"
				style={{ height: insets.top + WORDS_SHADE }}
			/>
			<View
				className="surface-from-bottom absolute inset-x-0 bottom-0"
				pointerEvents="none"
				style={{ height: insets.bottom + SCRUBBER_SHADE }}
			/>
			<View
				className="absolute inset-x-0 h-11 items-center justify-center"
				pointerEvents="none"
				style={{ top: insets.top + 8 }}
			>
				<PlaybackClock leaves={morning.leaves} scene={scene} />
			</View>
			<View
				className="absolute"
				pointerEvents="none"
				style={{ left: GAP, right: GAP, top: insets.top + 62 }}
			>
				<Commentary headlines={headlines} seconds={seconds} />
			</View>
			{isPlaying ? (
				<Pressable
					accessibilityRole="button"
					className="bg-surface-secondary absolute right-[18px] h-11 items-center justify-center rounded-full px-[18px] active:opacity-50"
					onPress={skip}
					style={{ top: insets.top + 8 }}
				>
					<Text
						className="text-foreground font-body text-[16px] tracking-[-0.3px]"
						maxFontSizeMultiplier={1.2}
					>
						Skip
					</Text>
				</Pressable>
			) : null}
			<View
				className="absolute"
				style={{ bottom: insets.bottom + 2, left: GAP }}
			>
				<Scrubber
					headlines={headlines}
					isReady={status !== "loading"}
					onGrab={pause}
					seconds={seconds}
					timeline={timeline}
					width={width - GAP * 2}
				/>
			</View>
		</View>
	);
}
