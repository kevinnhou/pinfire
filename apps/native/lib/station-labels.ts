import type { Region } from "react-native-maps";

import { STATION_DATA } from "../data/stations.gen";
import type { Station } from "./stations";

/** Any wider and the names collide. */
const NAMES_BELOW_DELTA = 0.07;

/** Keep the same list when a pan or zoom leaves the same names in view. */
export function stationLabels(previous: Station[], region: Region): Station[] {
	if (region.latitudeDelta >= NAMES_BELOW_DELTA) {
		return previous.length === 0 ? previous : [];
	}

	// Include half a screen beyond each edge so names are ready during a pan.
	const next = STATION_DATA.stations.filter(
		({ lat, lon }) =>
			Math.abs(lat - region.latitude) < region.latitudeDelta &&
			Math.abs(lon - region.longitude) < region.longitudeDelta
	);
	const unchanged =
		next.length === previous.length &&
		next.every((station, index) => station === previous[index]);
	return unchanged ? previous : next;
}
