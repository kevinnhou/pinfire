/** The rail network as the map draws it: shared track merged and in order. */

/** Paths are in metres east and north of here, on a flat projection. */
export const NETWORK_ORIGIN = { lat: -33.87, lon: 151.2 };

export interface NetworkPath {
	/** The part to draw, in metres along. The rest only lines up the join. */
	draw: [from: number, to: number];
	line: string;
	/**
	 * Repeating east, north and side, each as the change since the last point.
	 * Side is how many half line widths left of the shared track it runs.
	 */
	points: number[];
}

/** Where a station sits on one line's path. */
export interface NetworkCall {
	/** Metres along the path. */
	at: number;
	/** -1 when this path runs against the first one in its bundle. */
	facing: 1 | -1;
	path: number;
}

export interface NetworkStation {
	/** One per group of lines running side by side through the station. */
	bundles: NetworkCall[][];
	/** TfNSW stop ID. */
	id: string;
}

export interface RailNetwork {
	paths: NetworkPath[];
	stations: NetworkStation[];
}
