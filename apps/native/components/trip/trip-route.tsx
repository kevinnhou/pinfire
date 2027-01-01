/** The rider's trip on a map, with its times and stations written beside it. */
import { useThemeColor } from "heroui-native";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { RouteMap } from "@/components/trip/route-map";
import { ridesOf } from "@/lib/journey";
import type { TracedRide } from "@/lib/playback/traced";
import { traceLegs } from "@/lib/playback/traced";
import type { Projection, Window } from "@/lib/trip/labels";
import {
	LABEL_SIZES,
	placeLabels,
	routeLabels,
	routeSpots,
} from "@/lib/trip/labels";
import type { Option } from "@/lib/trip/plan";

const APPEAR = FadeIn.duration(200);
const DISAPPEAR = FadeOut.duration(110);

interface Route {
	/** The same for every train that runs this way. */
	key: string;
	/** Nothing if the app has no track for part of it. */
	rides?: TracedRide[];
}

const routeKey = ({ legs }: Option) =>
	ridesOf(legs)
		.map(({ line, stops }) =>
			[line, ...stops.map(({ station }) => station)].join(",")
		)
		.join(" ");

const findRoute = (journey: Option): Route => ({
	key: routeKey(journey),
	rides: traceLegs(ridesOf(journey.legs))?.filter((leg) => leg.mode !== "walk"),
});

interface Props {
	/** With platforms and tight changes, when there's room for them. */
	isFull: boolean;
	journey: Option;
	window: Window;
}

export function TripRoute({ isFull, journey, window }: Props) {
	const surface = useThemeColor("surface");
	const [lastRoute, setLastRoute] = useState(() => findRoute(journey));
	const [placed, setPlaced] = useState<{
		projection: Projection;
		rides: Route["rides"];
		window: Window;
	} | null>(null);

	// Another train on the same track keeps the same line on the map.
	let route = lastRoute;
	if (route.key !== routeKey(journey)) {
		route = findRoute(journey);
		setLastRoute(route);
	}
	const { rides } = route;
	const onPlaced = useCallback(
		(projection: Projection) => setPlaced({ projection, rides, window }),
		[rides, window]
	);
	if (!rides) {
		return null;
	}

	// Nothing is written while the map moves.
	const isPlaced = placed?.rides === rides && placed.window === window;
	const labels = isPlaced
		? placeLabels(
				routeLabels(journey, rides, isFull),
				routeSpots(rides),
				placed.projection,
				window
			)
		: [];
	const halo = {
		textShadowColor: surface,
		textShadowOffset: { height: 0, width: 0 },
		textShadowRadius: 6,
	};

	return (
		<>
			<RouteMap onPlaced={onPlaced} rides={rides} window={window} />
			{/* The words above say the same, so VoiceOver skips these. */}
			<View
				accessibilityElementsHidden
				className="absolute inset-0"
				importantForAccessibility="no-hide-descendants"
				pointerEvents="none"
			>
				{labels.map(({ isBefore, key, lines, time, width, x, y }) => (
					<Animated.View
						className={`absolute ${isBefore ? "items-end" : "items-start"}`}
						entering={APPEAR}
						exiting={DISAPPEAR}
						key={key}
						// Held on the station's side only, as the width is a guess.
						style={
							isBefore
								? { right: window.width - x - width, top: y }
								: { left: x, top: y }
						}
					>
						<Text
							className="text-foreground font-body tracking-[-0.7px]"
							maxFontSizeMultiplier={1}
							numberOfLines={1}
							style={[
								halo,
								{
									fontSize: LABEL_SIZES.time.font,
									lineHeight: LABEL_SIZES.time.height,
								},
							]}
						>
							{time}
						</Text>
						{lines.map((line) => (
							<Text
								className="text-foreground/85 font-body tracking-[-0.2px]"
								key={line}
								maxFontSizeMultiplier={1}
								numberOfLines={1}
								style={[
									halo,
									{
										fontSize: LABEL_SIZES.line.font,
										lineHeight: LABEL_SIZES.line.height,
									},
								]}
							>
								{line}
							</Text>
						))}
					</Animated.View>
				))}
			</View>
		</>
	);
}
