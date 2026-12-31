/** Sydney on Apple Maps, with every train and Metro line and station on it. */
import { useThemeColor } from "heroui-native";
import { memo, useEffect, useReducer, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { EdgePadding, Region } from "react-native-maps";
import MapView, { Marker, Polyline } from "react-native-maps";

import { LINE_SHAPES } from "@/data/shapes.gen";
import { STATION_DATA } from "@/data/stations.gen";
import { stationLabels } from "@/lib/station-labels";
import type { Position, Station } from "@/lib/stations";

const SYDNEY: Region = {
	latitude: -33.85,
	latitudeDelta: 0.55,
	longitude: 151.08,
	longitudeDelta: 0.55,
};
/** About the few stations around the rider. */
const NEARBY_DELTA = 0.035;
const LABEL_HEIGHT = 16;

const COLOURS = new Map(
	STATION_DATA.lines.map((line) => [line.id, line.colour])
);
const TRACKS = LINE_SHAPES.map(({ line, points }, index) => ({
	colour: COLOURS.get(line),
	coordinates: points.map(([latitude, longitude]) => ({ latitude, longitude })),
	key: `${line}-${index}`,
}));

const dotSize = (station: Station) => (station.lines.length > 1 ? 14 : 12);

/**
 * Apple Maps can shift an annotation when its height changes. Keep the dot
 * a fixed size and put the name in its own annotation below it.
 */
function StationDot({ station }: { station: Station }) {
	const interchange = station.lines.length > 1;
	const size = dotSize(station);

	return (
		<Marker
			accessibilityLabel={station.name}
			coordinate={{ latitude: station.lat, longitude: station.lon }}
			tracksViewChanges={false}
		>
			<View
				className="rounded-full bg-white"
				style={{
					borderColor: interchange ? "#1c1c1e" : COLOURS.get(station.lines[0]),
					borderWidth: interchange ? 3 : 2.5,
					height: size,
					width: size,
				}}
			/>
		</Marker>
	);
}

function StationName({ station }: { station: Station }) {
	const halo = useThemeColor("background");
	return (
		<Marker
			accessible={false}
			centerOffset={{ x: 0, y: (dotSize(station) + LABEL_HEIGHT) / 2 }}
			coordinate={{ latitude: station.lat, longitude: station.lon }}
			tracksViewChanges={false}
		>
			<Text
				className="text-foreground text-[11px] font-semibold"
				style={{
					height: LABEL_HEIGHT,
					textShadowColor: halo,
					textShadowRadius: 3,
				}}
			>
				{station.name}
			</Text>
		</Marker>
	);
}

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
	const [labels, updateLabels] = useReducer(stationLabels, []);

	useEffect(() => {
		if (isReady && position && canCentre.current) {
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
		<MapView
			initialRegion={SYDNEY}
			mapPadding={padding}
			mapType="mutedStandard"
			onMapReady={() => setIsReady(true)}
			onRegionChangeComplete={updateLabels}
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
		>
			{TRACKS.map((track) => (
				<Polyline
					coordinates={track.coordinates}
					key={track.key}
					lineCap="round"
					lineJoin="round"
					strokeColor={track.colour}
					strokeWidth={4}
				/>
			))}
			{STATION_DATA.stations.map((station) => (
				<StationDot key={station.id} station={station} />
			))}
			{labels.map((station) => (
				<StationName key={`name-${station.id}`} station={station} />
			))}
		</MapView>
	);
}

export const RailMap = memo(SydneyMap);
