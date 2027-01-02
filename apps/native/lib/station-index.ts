/** Every station the app knows, by its TfNSW stop ID. */
import { STATION_DATA } from "../data/stations.gen";
import type { Station } from "./stations";

const STATIONS = new Map(
	STATION_DATA.stations.map((station) => [station.id, station])
);

export const isStation = (id: string): boolean => STATIONS.has(id);

/** Throws if the app doesn't know the station. */
export const stationOf = (id: string): Station => {
	const station = STATIONS.get(id);
	if (!station) {
		throw new Error(`No station ${id}`);
	}
	return station;
};

/** Throws if the app doesn't know the station. */
export const stationName = (id: string): string => stationOf(id).name;
