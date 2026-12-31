import { requireNativeView } from "expo";

import type { NetworkPath, NetworkStation } from "@/lib/network";
import type { Position } from "@/lib/stations";

/** A size in points at each zoom. Steady outside them, and even in between. */
export type ZoomStops = [zoom: number, points: number][];

/** Which stations are named from this zoom on. */
export interface NameBand {
	/** Leaves out names that would cover another station. */
	clearOfDots: boolean;
	gapAcross: number;
	gapDown: number;
	/** Only stations with this many lines get a name. */
	minLines: number;
	zoom: number;
}

export interface MapMetrics {
	/** The white inside of a station. */
	dot: ZoomStops;
	/** Between lines side by side. */
	gap: ZoomStops;
	/** How much zoom passes before the lines are laid out again. */
	levelStep: number;
	line: ZoomStops;
	/** How long the last layout stays up while the next draws over it. */
	lingerSeconds: number;
	maxZoom: number;
	minZoom: number;
	nameFontSize: number;
	/** The most a rider's text size can grow a name to. */
	nameMaxFontSize: number;
	/** In order of zoom. */
	names: NameBand[];
	/** The outline of a station. */
	ring: ZoomStops;
	/** The least time between two layouts. */
	switchSeconds: number;
}

export interface MapPalette {
	/** Behind names, so they read over lines. */
	halo: string;
	/** The outline of a station with several lines. */
	hub: string;
	/** The inside of every station. */
	inside: string;
	/** By line ID. */
	lines: Record<string, string>;
	name: string;
}

/** Where the middle of the map can go. */
export interface CameraArea {
	latitude: number;
	latitudeDelta: number;
	longitude: number;
	longitudeDelta: number;
}

export interface MapNetwork {
	origin: Position;
	paths: NetworkPath[];
	stations: (Pick<NetworkStation, "bundles"> & {
		lines: string[];
		name: string;
	})[];
}

interface Props {
	area: CameraArea;
	metrics: MapMetrics;
	network: MapNetwork;
	palette: MapPalette;
}

interface NativeProps extends Pick<Props, "area" | "palette"> {
	metrics: string;
	network: string;
}

const NativeRailOverlay = requireNativeView<NativeProps>("RailOverlay");

/**
 * Draws the network on the map beside it, so put both in one parent. It takes
 * no space itself. The network and metrics go over as text, which is far
 * quicker than handing native code thousands of separate values.
 */
export function RailOverlay({ area, metrics, network, palette }: Props) {
	return (
		<NativeRailOverlay
			area={area}
			metrics={JSON.stringify(metrics)}
			network={JSON.stringify(network)}
			palette={palette}
		/>
	);
}
