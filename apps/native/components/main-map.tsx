/** The map behind everything, with the trip's times on it when there's a trip. */
import { useMemo, useState } from "react";
import type { EdgePadding } from "react-native-maps";

import { RailMap } from "@/components/rail-map";
import { TripLabels } from "@/components/trip/trip-labels";
import type { Position } from "@/lib/stations";
import type { Drawing, Way } from "@/lib/trip/drawing";
import { drawingFor } from "@/lib/trip/drawing";
import { routeSpots, stationSpot } from "@/lib/trip/labels";
import type { Projection, Window } from "@/lib/trip/map-view";
import { cornersOf } from "@/lib/trip/map-view";

/** A trip to show on the map. */
export interface MapTrip {
	from: string;
	/** Changes when the rider asks for something else, which moves the map to it. */
	subject: string;
	to: string;
	way: Way;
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
	const { from, subject, to, way } = trip ?? {};
	const [projection, setProjection] = useState<Projection | null>(null);
	const [drawn, setDrawn] = useState<Drawing>("nothing");

	const drawing = drawingFor(way, drawn);
	if (drawing !== drawn) {
		setDrawn(drawing);
	}

	const journey = typeof way === "object" ? way : undefined;
	// While a way is being found, the route on the map can be another trip's.
	const route = journey && typeof drawing === "object" ? drawing : undefined;
	// Until there's a train, the map already moves to where the trip goes.
	const focus = useMemo(() => {
		if (!(from && subject && to)) {
			return;
		}
		// A trip can start or end with a walk, away from the line.
		const ends = [stationSpot(from), stationSpot(to)];
		const line = route ? routeSpots(route.rides) : [];
		return { corners: cornersOf([...ends, ...line]), subject, window };
	}, [from, route, subject, to, window]);

	return (
		<>
			<RailMap
				drawing={drawing}
				focus={focus}
				onPlaced={setProjection}
				padding={padding}
				position={position}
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
