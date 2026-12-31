import { expect, it } from "vitest";

import { STATION_DATA } from "../data/stations.gen";
import { stationList } from "./station-search";
import { byDistance } from "./stations";

const { stations } = STATION_DATA;
const ranked = byDistance(stations, { lat: -33.883, lon: 151.207 });

it("lets riders browse every station before the first fix, then shows nearest", () => {
	const initial = stationList("", "nearest", undefined);
	expect(initial.order).toBe("name");
	expect(initial.sections.flatMap(({ data }) => data)).toEqual(stations);
	const located = stationList("", "nearest", ranked);
	expect(located.order).toBe("nearest");
	expect(located.sections[0].data[0].name).toBe("Central");
});

it("keeps the same sections when a position arrives after a letter pick or a retry fails", () => {
	const browsing = stationList("", "name", undefined);
	expect(stationList("", "name", ranked).sections).toBe(browsing.sections);
	expect(stationList("", "nearest", undefined).sections).toBe(
		browsing.sections
	);
});

it("keeps filtering while waiting for location and adds nearby alternatives once known", () => {
	const matches = stationList("olympic", "nearest", undefined);
	expect(matches.sections[0].data.map(({ name }) => name)).toEqual([
		"Olympic Park",
	]);
	expect(stationList("zzzzz", "name", undefined).sections[0].data).toEqual([]);
	const fallback = stationList("zzzzz", "name", ranked);
	expect(fallback.sections[0].data).toEqual(
		ranked.slice(0, 5).map(({ station }) => station)
	);
});
