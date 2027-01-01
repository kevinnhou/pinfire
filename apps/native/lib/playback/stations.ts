import { STATION_DATA } from "../../data/stations.gen";

const NAMES = new Map(STATION_DATA.stations.map(({ id, name }) => [id, name]));

export const isStation = (id: string): boolean => NAMES.has(id);

/** Throws if the app doesn't know the station. */
export const stationName = (id: string): string => {
	const name = NAMES.get(id);
	if (name === undefined) {
		throw new Error(`No station ${id}`);
	}
	return name;
};
