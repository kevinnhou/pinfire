/** Apple's map with only the rider's trip on it. It can't be moved by hand. */
import {
	memo,
	useCallback,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import MapView from "react-native-maps";
import { useReducedMotion } from "react-native-reanimated";
import { useUniwind } from "uniwind";

import { MAP_AREA } from "@/lib/map-look";
import { toCoordinate } from "@/lib/playback/map-space";
import {
	PLAYBACK_METRICS,
	playbackNetwork,
	playbackPalette,
} from "@/lib/playback/overlay";
import type { TracedRide } from "@/lib/playback/traced";
import type { Projection, Window } from "@/lib/trip/labels";
import { cornersOf, projectionOf, routeSpots } from "@/lib/trip/labels";
import type { MapMetrics } from "@/modules/rail-overlay";
import { RailOverlay } from "@/modules/rail-overlay";

/** The trip's own labels name its stations, so the overlay never does. */
const METRICS: MapMetrics = {
	...PLAYBACK_METRICS,
	names: [
		{
			clearOfDots: true,
			gapAcross: 0,
			gapDown: 0,
			minLines: Number.MAX_SAFE_INTEGER,
			zoom: 0,
		},
	],
};
/** Room for the words beside the route, and above and below it. */
const ROOM = { x: 96, y: 40 };
/** The map's middle can be well away from a route that's low on the screen. */
const AREA = { ...MAP_AREA, latitudeDelta: 4, longitudeDelta: 4 };
/** Longer than the map takes to move. */
const MOVING_MS = 500;

export interface RouteMapProps {
	/** How the trip sits on screen, once the map has stopped moving. */
	onPlaced: (projection: Projection) => void;
	rides: readonly TracedRide[];
	/** The part of the screen to fit the trip in. */
	window: Window;
}

function TripMap({ onPlaced, rides, window: { bottom, top } }: RouteMapProps) {
	const { theme } = useUniwind();
	const { height } = useWindowDimensions();
	const isStill = useReducedMotion();
	const map = useRef<MapView>(null);
	const hasFitted = useRef<boolean>(false);
	const [isReady, setIsReady] = useState(false);
	const network = useMemo(() => playbackNetwork({ legs: rides }), [rides]);
	const palette = useMemo(
		() => playbackPalette({ legs: rides }, theme === "dark" ? "dark" : "light"),
		[rides, theme]
	);
	const corners = useMemo(() => cornersOf(routeSpots(rides)), [rides]);

	const measure = useCallback(async () => {
		const places = corners.map((spot) =>
			map.current?.pointForCoordinate(toCoordinate(spot))
		);
		const [a, b] = await Promise.all(places);
		if (a && b) {
			onPlaced(projectionOf(corners, [a, b]));
		}
	}, [corners, onPlaced]);
	const settle = useEffectEvent(() => {
		// Leaving the screen can take the map away while it's being measured.
		measure().catch(() => undefined);
	});

	useEffect(() => {
		if (!isReady || bottom <= top) {
			return;
		}
		map.current?.fitToCoordinates(corners.map(toCoordinate), {
			animated: hasFitted.current && !isStill,
			edgePadding: {
				bottom: height - bottom + ROOM.y,
				left: ROOM.x,
				right: ROOM.x,
				top: top + ROOM.y,
			},
		});
		hasFitted.current = true;
		const timer = setTimeout(settle, MOVING_MS);
		return () => clearTimeout(timer);
	}, [bottom, corners, height, isReady, isStill, top]);

	return (
		<View
			collapsable={false}
			pointerEvents="none"
			style={StyleSheet.absoluteFill}
		>
			<MapView
				mapType="mutedStandard"
				onMapReady={() => setIsReady(true)}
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
				area={AREA}
				metrics={METRICS}
				network={network}
				palette={palette}
			/>
		</View>
	);
}

/** Handing the lines over again is slow, so it only happens when they change. */
export const RouteMap = memo(TripMap);
