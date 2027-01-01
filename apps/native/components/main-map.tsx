/** The map behind everything, with the trip's times on it when there's a trip. */
import { useMemo, useState } from "react";
import type { EdgePadding } from "react-native-maps";

import type { Route } from "@/components/rail-map";
import { RailMap } from "@/components/rail-map";
import { TripLabels } from "@/components/trip/trip-labels";
import { STATION_DATA } from "@/data/stations.gen";
import { ridesOf } from "@/lib/journey";
import { toSpot } from "@/lib/playback/map-space";
import { traceLegs } from "@/lib/playback/traced";
import type { Position } from "@/lib/stations";
import { toVec } from "@/lib/track";
import { routeSpots } from "@/lib/trip/labels";
import type { Projection, Window } from "@/lib/trip/map-view";
import { cornersOf } from "@/lib/trip/map-view";
import type { Option } from "@/lib/trip/plan";

const SPOTS = new Map(
	STATION_DATA.stations.map((station) => [station.id, toSpot(toVec(station))])
);

const routeKey = ({ legs }: Option) =>
	ridesOf(legs)
		.map(({ line, stops }) =>
			[line, ...stops.map(({ station }) => station)].join(",")
		)
		.join(" ");

/** Nothing if the app has no track for part of it. */
const routeOf = (journey: Option): Route | undefined => {
	const rides = traceLegs(ridesOf(journey.legs))?.filter(
		(leg) => leg.mode !== "walk"
	);
	return rides && { key: routeKey(journey), rides };
};

/** A trip to show on the map. */
export interface MapTrip {
	from: string;
	/** Whether a way to go is still being looked up. */
	isFinding: boolean;
	/** The way to go, once it's known. */
	journey?: Option;
	to: string;
}

interface Props {
	padding: EdgePadding;
	position?: Position;
	/** Left out to show the whole network. */
	trip?: MapTrip;
	/** Where a trip fits, clear of everything over the map. */
	window: Window;
}

export function MainMap({ padding, position, trip, window }: Props) {
	const { from, isFinding, journey, to } = trip ?? {};
	const [projection, setProjection] = useState<Projection | null>(null);
	const [drawn, setDrawn] = useState<{ key?: string; route?: Route }>({});

	// Another train on the same track keeps the same line on the map. The last one
	// stays while the next is found, as drawing the whole network in between is slow.
	const key = journey && routeKey(journey);
	let { route } = drawn;
	if (key !== drawn.key && !isFinding) {
		route = journey && routeOf(journey);
		setDrawn({ key, route });
	}

	const hasJourney = journey !== undefined;
	// Until there's a train, the map already moves to where the trip goes.
	const focus = useMemo(() => {
		const ends = from && to && [SPOTS.get(from), SPOTS.get(to)];
		const spots = hasJourney && route ? routeSpots(route.rides) : ends || [];
		const known = spots.filter((spot) => spot !== undefined);
		return known.length > 1 ? { corners: cornersOf(known), window } : undefined;
	}, [from, hasJourney, route, to, window]);

	return (
		<>
			<RailMap
				focus={focus}
				onPlaced={setProjection}
				padding={padding}
				position={position}
				route={route}
			/>
			{journey && projection && route ? (
				<TripLabels
					journey={journey}
					position={position}
					projection={projection}
					rides={route.rides}
					window={window}
				/>
			) : null}
		</>
	);
}
