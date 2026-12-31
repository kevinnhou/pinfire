/** Sydney on Apple Maps, with every train and Metro line and station on it. */
import { useThemeColor } from "heroui-native";
import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { EdgePadding, Region } from "react-native-maps";
import MapView, { Marker, Polyline } from "react-native-maps";

import { LINE_SHAPES } from "@/data/shapes.gen";
import { STATION_DATA } from "@/data/stations.gen";
import type { Position, Station } from "@/lib/stations";

const SYDNEY: Region = {
	latitude: -33.85,
	latitudeDelta: 0.55,
	longitude: 151.08,
	longitudeDelta: 0.55,
};
/** About the few stations around the rider. */
const NEARBY_DELTA = 0.035;
/** Station names appear once zoomed in this far; any wider and they collide. */
const NAMES_BELOW_DELTA = 0.07;

const COLOURS = new Map(
	STATION_DATA.lines.map((line) => [line.id, line.colour])
);
const TRACKS = LINE_SHAPES.map(({ line, points }, index) => ({
	colour: COLOURS.get(line),
	coordinates: points.map(([latitude, longitude]) => ({ latitude, longitude })),
	key: `${line}-${index}`,
}));

function Dot({ named, station }: { named: boolean; station: Station }) {
	const halo = useThemeColor("background");
	const interchange = station.lines.length > 1;

	return (
		<Marker
			coordinate={{ latitude: station.lat, longitude: station.lon }}
			tracksViewChanges={false}
		>
			<View className="items-center">
				{/* Balances the name below, so the dot stays on the coordinate. */}
				{named ? <View className="h-4" /> : null}
				<View
					className={`rounded-full bg-white ${interchange ? "size-3.5 border-[3px]" : "size-3 border-[2.5px]"}`}
					style={{
						borderColor: interchange
							? "#1c1c1e"
							: COLOURS.get(station.lines[0]),
					}}
				/>
				{named ? (
					<Text
						className="text-foreground h-4 text-[11px] font-semibold"
						style={{ textShadowColor: halo, textShadowRadius: 3 }}
					>
						{station.name}
					</Text>
				) : null}
			</View>
		</Marker>
	);
}

const StationMarker = memo(Dot);

export interface RailMapProps {
	/** The part of the map covered by other things, so it centres clear of them. */
	padding: EdgePadding;
	/** Centres here once, when first known. */
	position?: Position;
}

function SydneyMap({ padding, position }: RailMapProps) {
	const map = useRef<MapView>(null);
	const hasCentred = useRef(false);
	const [isReady, setIsReady] = useState(false);
	const [region, setRegion] = useState(SYDNEY);

	useEffect(() => {
		if (isReady && position && !hasCentred.current) {
			hasCentred.current = true;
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

	// Names only for what's on screen: 185 labels at once would be unreadable.
	const isNamed = ({ lat, lon }: Station) =>
		region.latitudeDelta < NAMES_BELOW_DELTA &&
		Math.abs(lat - region.latitude) < region.latitudeDelta &&
		Math.abs(lon - region.longitude) < region.longitudeDelta;

	return (
		<MapView
			initialRegion={SYDNEY}
			mapPadding={padding}
			mapType="mutedStandard"
			onMapReady={() => setIsReady(true)}
			onRegionChangeComplete={setRegion}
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
			{STATION_DATA.stations.map((station) => {
				const named = isNamed(station);
				return (
					// A new key redraws the marker, which otherwise keeps its first look.
					<StationMarker
						key={`${station.id}-${named}`}
						named={named}
						station={station}
					/>
				);
			})}
		</MapView>
	);
}

export const RailMap = memo(SydneyMap);
