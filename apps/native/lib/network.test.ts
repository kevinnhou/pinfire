import { expect, it } from "vitest";

import { NETWORK } from "../data/network.gen";
import { pointAt } from "./path-fixtures";
import { stationOf } from "./station-index";
import { between, toVec } from "./track";

/** Lines side by side run a little way from where a station really is. */
const STATION_METRES = 200;

it("draws every line of every station, through the station", () => {
	for (const { bundles, id } of NETWORK.stations) {
		const { lines, name, ...position } = stationOf(id);
		const calls = bundles
			.flat()
			.map(({ at, path }) => ({ at, path: NETWORK.paths[path] }));
		const drawn = calls.filter(
			({ at, path: { draw } }) => at >= draw[0] && at <= draw[1]
		);

		expect(new Set(drawn.map(({ path }) => path.line)), name).toEqual(
			new Set(lines)
		);
		for (const { at, path } of drawn) {
			const away = between(pointAt(path, at), toVec(position));
			expect(away, `${path.line} at ${name}`).toBeLessThan(STATION_METRES);
		}
	}
});
