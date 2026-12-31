/** Sydney on Apple Maps, with every train and Metro line and station on it. */
import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { EdgePadding, Region } from "react-native-maps";
import MapView from "react-native-maps";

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
import type { Position } from "@/lib/stations";
import type { MapNetwork } from "@/modules/rail-overlay";
import { RailOverlay } from "@/modules/rail-overlay";
import { useAppThemeStore } from "@/stores/theme-store";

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

export interface RailMapProps {
	/** The part of the map covered by other things, so it centres clear of them. */
	padding: EdgePadding;
	/** Centres here once, unless the rider has already moved the map. */
	position?: Position;
}

function SydneyMap({ padding, position }: RailMapProps) {
	const map = useRef<MapView>(null);
	const canCentre = useRef(true);
	const [isReady, setIsReady] = useState(false);
	const theme = useAppThemeStore((s) => s.currentTheme);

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
				mapPadding={padding}
				mapType="mutedStandard"
				onMapReady={() => setIsReady(true)}
				onTouchStart={() => {
					// A late first fix mustn't take the camera back from the rider.
					canCentre.current = false;
				}}
				pitchEnabled={false}
				ref={map}
				rotateEnabled={false}
				showsCompass={false}
				showsPointsOfInterests={false}
				showsUserLocation={Boolean(position)}
				style={StyleSheet.absoluteFill}
			/>
			<RailOverlay
				area={MAP_AREA}
				metrics={MAP_METRICS}
				network={MAP_NETWORK}
				palette={MAP_PALETTES[theme]}
			/>
		</View>
	);
}

export const RailMap = memo(SydneyMap);
