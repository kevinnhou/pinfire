/** Apple's map with the rider's lines on it, steered by the playback. */

import { memo, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import MapView from "react-native-maps";
import type { DerivedValue } from "react-native-reanimated";
import Animated, {
	useAnimatedProps,
	useSharedValue,
} from "react-native-reanimated";
import { useUniwind } from "uniwind";

import { MAP_AREA } from "@/lib/map-look";
import type { Frame } from "@/lib/playback/camera";
import { METRES_PER_POINT, toCoordinate } from "@/lib/playback/map-space";
import {
	PLAYBACK_METRICS,
	playbackNetwork,
	playbackPalette,
} from "@/lib/playback/overlay";
import type { Scene } from "@/lib/playback/scene";
import type { TracedMorning } from "@/lib/playback/traced";
import { RailOverlay } from "@/modules/rail-overlay";

/**
 * Moving the map as a prop puts it on screen in the same frame as the trains.
 * Its own methods for moving it arrive a little later, so trains would slide.
 */
const SteeredMap = Animated.createAnimatedComponent(MapView);

/** How much of the ground Apple's camera sees, from top to bottom. */
const FIELD_OF_VIEW = Math.PI / 6;
const MEASURE_EVERY_MS = 90;
const MOST_MEASURES = 10;
/** How far apart two places are when measuring, in points. */
const RULER = 120;
/** Close enough that nobody could see it. */
const GOOD_ENOUGH = { points: 0.4, size: 0.002 };

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

interface Props {
	frame: Frame;
	morning: TracedMorning;
	/** The map and the trains line up, so it can start. */
	onReady: () => void;
	scene: DerivedValue<Scene>;
}

function RiderMap({ frame, morning, onReady, scene }: Props) {
	const { theme } = useUniwind();
	const map = useRef<MapView>(null);
	const network = useMemo(() => playbackNetwork(morning), [morning]);
	const palette = useMemo(
		() => playbackPalette(morning, theme === "dark" ? "dark" : "light"),
		[morning, theme]
	);
	const middle = (frame.top + frame.bottom) / 2;

	/**
	 * How the camera relates to the screen: how far away it is at zoom 0, and
	 * how far below its own middle the playback's middle is. A first guess, until
	 * the map has been measured.
	 */
	const fit = useSharedValue({
		below: middle - frame.height / 2,
		distance:
			(METRES_PER_POINT * frame.height) / (2 * Math.tan(FIELD_OF_VIEW / 2)),
	});

	const camera = useAnimatedProps(() => {
		const {
			map: place,
			middle: [x, y],
		} = scene.get();
		const { below, distance } = fit.get();
		return {
			camera: {
				altitude: distance / place.scale,
				center: toCoordinate([x, y - below / place.scale]),
				heading: 0,
				pitch: 0,
			},
		};
	});

	/** How far off the map is, by asking it where two places are. */
	const measure = async () => {
		const {
			map: place,
			middle: [x, y],
		} = scene.get();
		const places = [x, x + RULER / place.scale].map((at) =>
			map.current?.pointForCoordinate(toCoordinate([at, y]))
		);
		const [from, to] = await Promise.all(places);
		return from && to
			? { below: from.y - middle, size: (to.x - from.x) / RULER }
			: undefined;
	};

	/** Corrects the guess until the map has been right twice in a row. */
	const lineUp = async (measures = 0, timesRight = 0): Promise<void> => {
		if (timesRight === 2 || measures === MOST_MEASURES) {
			return;
		}
		await wait(MEASURE_EVERY_MS);
		const off = await measure().catch(() => undefined);
		// Until the camera first moves, it still shows the whole world.
		if (!off || off.size < 0.5 || off.size > 2) {
			return lineUp(measures + 1);
		}
		const isRight =
			Math.abs(off.below) < GOOD_ENOUGH.points &&
			Math.abs(off.size - 1) < GOOD_ENOUGH.size;
		if (!isRight) {
			const { below, distance } = fit.get();
			fit.set({ below: below - off.below, distance: distance * off.size });
		}
		return lineUp(measures + 1, isRight ? timesRight + 1 : 0);
	};

	return (
		<View
			collapsable={false}
			pointerEvents="none"
			style={StyleSheet.absoluteFill}
		>
			<SteeredMap
				animatedProps={camera}
				// Clear of the track along the bottom.
				appleLogoInsets={{ bottom: 62, left: 10, right: 0, top: 0 }}
				legalLabelInsets={{ bottom: 62, left: 0, right: 10, top: 0 }}
				mapType="mutedStandard"
				onMapReady={() => lineUp().then(onReady)}
				pitchEnabled={false}
				ref={map}
				rotateEnabled={false}
				scrollEnabled={false}
				showsCompass={false}
				showsPointsOfInterests={false}
				style={StyleSheet.absoluteFill}
				zoomEnabled={false}
			/>
			<RailOverlay
				area={MAP_AREA}
				metrics={PLAYBACK_METRICS}
				network={network}
				palette={palette}
			/>
		</View>
	);
}

/** Handing the lines over again is slow, so it only happens when they change. */
export const PlaybackMap = memo(RiderMap);
