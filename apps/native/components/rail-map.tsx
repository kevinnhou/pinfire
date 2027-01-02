/** Sydney on Apple Maps, with the whole network on it or only the rider's trip. */
import { memo, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import type { EdgePadding, Region } from "react-native-maps";
import MapView from "react-native-maps";
import { useUniwind } from "uniwind";

import { NETWORK } from "@/data/network.gen";
import type { MapCameraOptions } from "@/hooks/use-map-camera";
import { useMapCamera } from "@/hooks/use-map-camera";
import {
	MAP_AREA,
	MAP_METRICS,
	MAP_PALETTES,
	MAP_ZOOM_RANGE,
} from "@/lib/map-look";
import { NETWORK_ORIGIN } from "@/lib/network";
import {
	PLAYBACK_METRICS,
	playbackNetwork,
	playbackPalette,
} from "@/lib/playback/overlay";
import type { TracedRide } from "@/lib/playback/traced";
import { stationOf } from "@/lib/station-index";
import type { Drawing } from "@/lib/trip/drawing";
import { ABOVE_SCREEN } from "@/lib/trip/map-view";
import type { MapMetrics, MapNetwork } from "@/modules/rail-overlay";
import { RailOverlay } from "@/modules/rail-overlay";

const SYDNEY: Region = {
	latitude: -33.85,
	latitudeDelta: 0.55,
	longitude: 151.08,
	longitudeDelta: 0.55,
};

const MAP_NETWORK: MapNetwork = {
	origin: NETWORK_ORIGIN,
	paths: NETWORK.paths,
	stations: NETWORK.stations.map(({ bundles, id }) => {
		const { lines, name } = stationOf(id);
		return { bundles, lines, name };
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

/** What the overlay needs for the lines it's to draw, if there are any. */
const overlayFor = (drawing: Drawing, mode: "dark" | "light") => {
	if (drawing === "nothing") {
		return;
	}
	if (drawing === "network") {
		return {
			area: MAP_AREA,
			metrics: MAP_METRICS,
			network: MAP_NETWORK,
			palette: MAP_PALETTES[mode],
		};
	}
	return {
		area: TRIP_AREA,
		metrics: TRIP_METRICS,
		network: tripNetwork(drawing.rides),
		palette: playbackPalette({ legs: drawing.rides }, mode),
	};
};

interface Props extends MapCameraOptions {
	drawing: Drawing;
	/** The part of the map covered by other things, so it centres clear of them. */
	padding: EdgePadding;
}

function SydneyMap({ drawing, focus, onPlaced, padding, position }: Props) {
	const map = useRef<MapView>(null);
	const camera = useMapCamera(map, { focus, onPlaced, position });
	const { theme } = useUniwind();
	const mode = theme === "dark" ? "dark" : "light";
	const mapPadding = useMemo(
		() => ({ ...padding, top: padding.top + ABOVE_SCREEN }),
		[padding]
	);
	const overlay = useMemo(() => overlayFor(drawing, mode), [drawing, mode]);

	return (
		<View collapsable={false} style={StyleSheet.absoluteFill}>
			<MapView
				{...camera}
				cameraZoomRange={MAP_ZOOM_RANGE}
				initialRegion={SYDNEY}
				mapPadding={mapPadding}
				mapType="mutedStandard"
				pitchEnabled={false}
				ref={map}
				rotateEnabled={false}
				showsCompass={false}
				showsPointsOfInterests={false}
				showsUserLocation={Boolean(position)}
				style={[StyleSheet.absoluteFill, { top: -ABOVE_SCREEN }]}
			/>
			{/* It keeps the names it starts with, so another way to go is another one. */}
			{overlay && (
				<RailOverlay
					key={typeof drawing === "object" ? drawing.key : drawing}
					{...overlay}
				/>
			)}
		</View>
	);
}

/** Handing the lines over again is slow, so it only happens when they change. */
export const RailMap = memo(SydneyMap);
