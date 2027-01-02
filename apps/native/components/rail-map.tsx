/** Sydney on Apple Maps, with the whole network on it or only the rider's trip. */
import {
	memo,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react";
import { StyleSheet, View } from "react-native";
import type { EdgePadding, Region } from "react-native-maps";
import MapView from "react-native-maps";
import { useReducedMotion } from "react-native-reanimated";
import { useUniwind } from "uniwind";

import { NETWORK } from "@/data/network.gen";
import { STATION_DATA } from "@/data/stations.gen";
import {
	isInMapArea,
	MAP_AREA,
	MAP_METRICS,
	MAP_PALETTES,
	MAP_ZOOM_RANGE,
} from "@/lib/map-look";
import { NETWORK_ORIGIN } from "@/lib/network";
import { toCoordinate, toSpot } from "@/lib/playback/map-space";
import {
	PLAYBACK_METRICS,
	playbackNetwork,
	playbackPalette,
} from "@/lib/playback/overlay";
import type { TracedRide } from "@/lib/playback/traced";
import type { Position } from "@/lib/stations";
import { toVec } from "@/lib/track";
import type {
	Corners,
	View as MapLook,
	Projection,
	Window,
} from "@/lib/trip/map-view";
import {
	cameraFor,
	fitted,
	isCloseTo,
	projectionOf,
} from "@/lib/trip/map-view";
import type { MapMetrics, MapNetwork } from "@/modules/rail-overlay";
import { RailOverlay } from "@/modules/rail-overlay";

const SYDNEY: Region = {
	latitude: -33.85,
	latitudeDelta: 0.55,
	longitude: 151.08,
	longitudeDelta: 0.55,
};
/** About the few stations around the rider. */
const NEARBY_DELTA = 0.035;

const STATIONS = new Map(STATION_DATA.stations.map((s) => [s.id, s]));
const MAP_NETWORK: MapNetwork = {
	origin: NETWORK_ORIGIN,
	paths: NETWORK.paths,
	stations: NETWORK.stations.flatMap(({ bundles, id }) => {
		const station = STATIONS.get(id);
		return station
			? [{ bundles, lines: station.lines, name: station.name }]
			: [];
	}),
};

/** The trip's own labels name where they get on, change and get off. */
const TRIP_METRICS: MapMetrics = {
	...PLAYBACK_METRICS,
	names: [
		{
			clearOfDots: true,
			gapAcross: 0,
			gapDown: 0,
			minLines: Number.MAX_SAFE_INTEGER,
			zoom: 0,
		},
		// Closer in than a whole trip ever is, the stops on the way get theirs.
		{ clearOfDots: true, gapAcross: 8, gapDown: 4, minLines: 1, zoom: 13.5 },
	],
};
/** The map's middle can be well away from a trip near the top of the screen. */
const TRIP_AREA = { ...MAP_AREA, latitudeDelta: 4, longitudeDelta: 4 };
/**
 * iOS blurs the top of every map, behind the clock. That part is kept above the
 * screen, so what shows is clear right to the edge.
 */
const ABOVE_SCREEN = 128;
/** Longer than the map takes to move. */
const MOVING_MS = 600;
/** It checks where it ended up, and moves again if that's off. */
const MOST_MOVES = 3;

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** The trip's stations, without names for the ones that have labels. */
const tripNetwork = (legs: readonly TracedRide[]): MapNetwork => {
	const network = playbackNetwork({ legs });
	return {
		...network,
		stations: network.stations.map((station) =>
			station.lines.length > 1 ? { ...station, name: "" } : station
		),
	};
};

/** The way a trip goes. */
export interface Route {
	/** The same for every train that runs this way. */
	key: string;
	rides: readonly TracedRide[];
}

/** What to show in the part of the screen that's clear. */
export interface Focus {
	corners: Corners;
	window: Window;
}

export interface RailMapProps {
	/** Moves here whenever it changes. The rider can move away again. */
	focus?: Focus;
	/** Where everything is once the map is still, or nothing while it moves. */
	onPlaced: (projection: Projection | null) => void;
	/** The part of the map covered by other things, so it centres clear of them. */
	padding: EdgePadding;
	/** Centres here once, unless there's been something else to see. */
	position?: Position;
	/** The only trip to draw, in place of the whole network. */
	route?: Route;
}

function SydneyMap({
	focus,
	onPlaced,
	padding,
	position,
	route,
}: RailMapProps) {
	const map = useRef<MapView>(null);
	const canCentre = useRef<boolean>(true);
	/** Counts up each time the map sets off, however that came about. */
	const moves = useRef(0);
	const stopAiming = useRef<(() => void) | null>(null);
	const [isReady, setIsReady] = useState(false);
	const isStill = useReducedMotion();
	const { theme } = useUniwind();
	const mode = theme === "dark" ? "dark" : "light";
	const mapPadding = useMemo(
		() => ({ ...padding, top: padding.top + ABOVE_SCREEN }),
		[padding]
	);
	const overlay = useMemo(
		() =>
			route
				? {
						area: TRIP_AREA,
						metrics: TRIP_METRICS,
						network: tripNetwork(route.rides),
						palette: playbackPalette({ legs: route.rides }, mode),
					}
				: {
						area: MAP_AREA,
						metrics: MAP_METRICS,
						network: MAP_NETWORK,
						palette: MAP_PALETTES[mode],
					},
		[mode, route]
	);

	/** Where the camera is, and where that puts two places. */
	const look = async (corners: Corners): Promise<MapLook | undefined> => {
		const [camera, a, b] = await Promise.all([
			map.current?.getCamera(),
			...corners.map((spot) =>
				map.current?.pointForCoordinate(toCoordinate(spot))
			),
		] as const);
		if (!(camera?.altitude && a && b)) {
			return;
		}
		const projection = projectionOf(corners, [
			{ x: a.x, y: a.y - ABOVE_SCREEN },
			{ x: b.x, y: b.y - ABOVE_SCREEN },
		]);
		const { latitude, longitude } = camera.center;
		const [x, y] = toSpot(toVec({ lat: latitude, lon: longitude }));
		return {
			altitude: camera.altitude,
			middle: {
				x: x * projection.scale + projection.x,
				y: y * projection.scale + projection.y,
			},
			projection,
		};
	};

	const settle = async () => {
		const at = moves.current;
		const view = focus && (await look(focus.corners));
		if (view && at === moves.current) {
			onPlaced(view.projection);
		}
	};

	const aim = useEffectEvent(async (isWanted: () => boolean) => {
		if (!focus) {
			return;
		}
		const { corners, window } = focus;
		const next = fitted(corners, window);
		const moveUpTo = async (times: number): Promise<void> => {
			const view = await look(corners);
			if (!(view && isWanted())) {
				return;
			}
			if (isCloseTo(corners, view.projection, next)) {
				onPlaced(view.projection);
				return;
			}
			if (times === 0) {
				return;
			}
			const camera = cameraFor(view, next);
			if (isStill) {
				map.current?.setCamera(camera);
			} else {
				map.current?.animateCamera(camera);
			}
			await wait(MOVING_MS);
			if (isWanted()) {
				await moveUpTo(times - 1);
			}
		};
		await moveUpTo(MOST_MOVES);
	});

	useEffect(() => {
		if (!(isReady && focus)) {
			return;
		}
		canCentre.current = false;
		let isWanted = true;
		const stop = () => {
			isWanted = false;
		};
		stopAiming.current = stop;
		// Leaving can take the map away while it's being measured.
		aim(() => isWanted).catch(() => undefined);
		return stop;
	}, [focus, isReady]);

	useEffect(() => {
		// From another city, the opening view of Sydney is more use.
		if (isReady && position && isInMapArea(position) && canCentre.current) {
			canCentre.current = false;
			map.current?.animateToRegion(
				{
					latitude: position.lat,
					latitudeDelta: NEARBY_DELTA,
					longitude: position.lon,
					longitudeDelta: NEARBY_DELTA,
				},
				0
			);
		}
	}, [isReady, position]);

	return (
		<View collapsable={false} style={StyleSheet.absoluteFill}>
			<MapView
				cameraZoomRange={MAP_ZOOM_RANGE}
				initialRegion={SYDNEY}
				mapPadding={mapPadding}
				mapType="mutedStandard"
				onMapReady={() => setIsReady(true)}
				onRegionChangeComplete={() => {
					settle().catch(() => undefined);
				}}
				onRegionChangeStart={() => {
					moves.current += 1;
					onPlaced(null);
				}}
				onTouchStart={() => {
					// Nothing takes the map back from the rider's finger.
					canCentre.current = false;
					stopAiming.current?.();
				}}
				pitchEnabled={false}
				ref={map}
				rotateEnabled={false}
				showsCompass={false}
				showsPointsOfInterests={false}
				showsUserLocation={Boolean(position)}
				style={[StyleSheet.absoluteFill, { top: -ABOVE_SCREEN }]}
			/>
			{/* It keeps the names it starts with, so another way to go is another one. */}
			<RailOverlay key={route?.key ?? "network"} {...overlay} />
		</View>
	);
}

/** Handing the lines over again is slow, so it only happens when they change. */
export const RailMap = memo(SydneyMap);
