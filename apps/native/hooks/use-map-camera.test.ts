import type { GestureResponderEvent } from "react-native";
import type MapView from "react-native-maps";
import { beforeEach, expect, it, vi } from "vitest";

import { runHook, settled } from "@/lib/hook-fixtures";
import { HORNSBY, MARTIN_PLACE } from "@/lib/trip/fixtures";
import { stationSpot } from "@/lib/trip/labels";
import type { Focus } from "@/lib/trip/map-view";
import { cornersOf } from "@/lib/trip/map-view";
import { useMapCamera } from "./use-map-camera";

vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));

/** Goes where it's told, but never ends up where the app wants it. */
const fake = {
	animateCamera: vi.fn(),
	animateToRegion: vi.fn(),
	getCamera: () =>
		Promise.resolve({
			altitude: 50_000,
			center: { latitude: -33.8, longitude: 151.1 },
			heading: 0,
			pitch: 0,
		}),
	pointForCoordinate: ({ latitude, longitude }: Record<string, number>) =>
		Promise.resolve({ x: longitude * 1000, y: latitude * -1000 }),
};
const map = { current: fake as unknown as MapView };

const TRIP = {
	from: HORNSBY,
	to: MARTIN_PLACE,
	when: {
		date: "2027-01-04",
		goal: { kind: "arrive-by" as const, time: 540 },
	},
};
const ENDS = cornersOf([stationSpot(HORNSBY), stationSpot(MARTIN_PLACE)]);
const MONDAY: Focus = {
	corners: ENDS,
	subject: { trip: TRIP, view: "monday" },
	window: { bottom: 500, top: 60, width: 402 },
};
/** The same trip, once its line is known. */
const withLine = (): Focus => ({ ...MONDAY, corners: [...ENDS] });
const CENTRAL = { lat: -33.88, lon: 151.2 };
const MELBOURNE = { lat: -37.81, lon: 144.96 };

interface Given {
	focus?: Focus;
	position?: typeof CENTRAL;
}
const start = async (given: Given) => {
	const camera = await runHook(
		(options: Given) => useMapCamera(map, { ...options, onPlaced: vi.fn() }),
		given
	);
	await settled(camera.latest().onMapReady);
	return camera;
};
type Camera = Awaited<ReturnType<typeof start>>;

const touchAt = (x: number, y: number, fingers = 1) =>
	({
		nativeEvent: { pageX: x, pageY: y, touches: new Array(fingers) },
	}) as unknown as GestureResponderEvent;
/** Whether it still moves itself when more is known about the same trip. */
const isApps = async (camera: Camera) => {
	fake.animateCamera.mockClear();
	await camera.render({ focus: withLine() });
	return fake.animateCamera.mock.calls.length > 0;
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers();
	return () => vi.useRealTimers();
});

it("goes to a trip once the map is ready, and follows what's known", async () => {
	const camera = await start({ focus: MONDAY });
	expect(fake.animateCamera).toHaveBeenCalled();
	expect(await isApps(camera)).toBe(true);
});

it("stays with the app when the rider only taps the map", async () => {
	const camera = await start({ focus: MONDAY });
	const { onTouchMove, onTouchStart } = camera.latest();
	onTouchStart(touchAt(200, 300));
	// Fingers are never quite still.
	onTouchMove(touchAt(203, 304));
	vi.advanceTimersByTime(1000);
	onTouchStart(touchAt(200, 300));
	expect(await isApps(camera)).toBe(true);
});

it.each([
	["drag", [touchAt(200, 300)], [touchAt(200, 315)]],
	["pinch", [touchAt(200, 300, 2)], []],
	["tap twice", [touchAt(200, 300), touchAt(201, 300)], []],
])("is the rider's once they %s it", async (_, starts, drags) => {
	const camera = await start({ focus: MONDAY });
	vi.advanceTimersByTime(1000);
	for (const touch of starts) {
		camera.latest().onTouchStart(touch);
	}
	for (const touch of drags) {
		camera.latest().onTouchMove(touch);
	}
	expect(await isApps(camera)).toBe(false);
	// Until they ask to see something else.
	const tuesday = { trip: TRIP, view: "tuesday" };
	await camera.render({ focus: { ...MONDAY, subject: tuesday } });
	expect(fake.animateCamera).toHaveBeenCalled();
});

it("centres on the rider once", async () => {
	const camera = await start({});
	expect(fake.animateToRegion).not.toHaveBeenCalled();
	await camera.render({ position: CENTRAL });
	await camera.render({ position: { ...CENTRAL, lat: -33.87 } });
	expect(fake.animateToRegion).toHaveBeenCalledTimes(1);
});

it("doesn't centre on a rider who's in another city, or has a trip to see", async () => {
	await start({ position: MELBOURNE });
	await start({ focus: MONDAY, position: CENTRAL });
	expect(fake.animateToRegion).not.toHaveBeenCalled();
});
