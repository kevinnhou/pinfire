import type { RefObject } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { GestureResponderEvent } from "react-native";
import type MapView from "react-native-maps";
import { useReducedMotion } from "react-native-reanimated";

import { isInMapArea } from "@/lib/map-look";
import { toCoordinate, toSpot } from "@/lib/playback/map-space";
import type { Position } from "@/lib/stations";
import { toVec } from "@/lib/track";
import type { Owner } from "@/lib/trip/camera-owner";
import { ownerFor } from "@/lib/trip/camera-owner";
import type { Corners, Focus, Projection, View } from "@/lib/trip/map-view";
import {
	ABOVE_SCREEN,
	cameraFor,
	fitted,
	isCloseTo,
	projectionOf,
} from "@/lib/trip/map-view";

/** About the few stations around the rider. */
const NEARBY_DELTA = 0.035;
/** Longer than the map takes to move. */
const MOVING_MS = 600;
/** A finger that moves further than this isn't tapping, in points. */
const TAP_POINTS = 10;
/** Two taps closer together than this zoom in. */
const DOUBLE_TAP_MS = 300;
/** It checks where it ended up, and moves again if that's off. */
const MOST_MOVES = 3;

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

export interface MapCameraOptions {
	/** Moves here as it changes, until the rider moves the map themselves. */
	focus?: Focus;
	/** Where everything is once the map is still, or nothing while it moves. */
	onPlaced: (projection: Projection | null) => void;
	/** Centres here once, unless there's been something else to see. */
	position?: Position;
}

/** Aims a map at what there is to see. Spread what it returns on the map. */
export function useMapCamera(
	map: RefObject<MapView | null>,
	{ focus, onPlaced, position }: MapCameraOptions
) {
	const owner = useRef<Owner>({ by: "nobody" });
	const touch = useRef({ at: 0, x: 0, y: 0 });
	/** Counts up each time the map sets off, however that came about. */
	const moves = useRef(0);
	const [isReady, setIsReady] = useState(false);
	const isStill = useReducedMotion();

	/** Where the camera is, and where that puts two places. */
	const look = async (corners: Corners): Promise<View | undefined> => {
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
		if (!isReady) {
			return;
		}
		owner.current = ownerFor(owner.current, focus?.subject);
		if (owner.current.by !== "app") {
			return;
		}
		let isLatest = true;
		// Leaving can take the map away while it's being measured.
		aim(() => isLatest && owner.current.by === "app").catch(() => undefined);
		return () => {
			isLatest = false;
		};
	}, [focus, isReady]);

	useEffect(() => {
		// From another city, the opening view of Sydney is more use.
		if (
			isReady &&
			position &&
			isInMapArea(position) &&
			owner.current.by === "nobody"
		) {
			owner.current = { ...owner.current, by: "app" };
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
	}, [isReady, map, position]);

	const giveToRider = () => {
		owner.current = { ...owner.current, by: "rider" };
	};

	// Apple's maps don't say whether the rider moved them, so it goes by touch.
	return {
		onMapReady: () => setIsReady(true),
		onRegionChangeComplete: () => {
			settle().catch(() => undefined);
		},
		onRegionChangeStart: () => {
			moves.current += 1;
			onPlaced(null);
		},
		onTouchMove: ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
			const { x, y } = touch.current;
			if (Math.hypot(pageX - x, pageY - y) > TAP_POINTS) {
				giveToRider();
			}
		},
		onTouchStart: ({
			nativeEvent: { pageX, pageY, touches },
		}: GestureResponderEvent) => {
			const now = Date.now();
			if (touches.length > 1 || now - touch.current.at < DOUBLE_TAP_MS) {
				giveToRider();
			}
			touch.current = { at: now, x: pageX, y: pageY };
		},
	};
}
