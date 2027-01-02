/** Reads the map's paths as the overlay does, for testing them. */
import type { NetworkPath } from "./network";
import type { Vec } from "./track";

interface Corner {
	along: number;
	point: Vec;
}

/** A path's points and how far along it each is. */
export const cornersOf = ({ points }: NetworkPath): Corner[] => {
	const corners: Corner[] = [];
	let [along, east, north] = [0, 0, 0];
	for (let i = 0; i < points.length; i += 3) {
		along += i === 0 ? 0 : Math.hypot(points[i], points[i + 1]);
		east += points[i];
		north += points[i + 1];
		corners.push({ along, point: [east, north] });
	}
	return corners;
};

/** Where a path is this many metres along. */
export const pointAt = (path: NetworkPath, metres: number): Vec => {
	const corners = cornersOf(path);
	const next = corners.findIndex(({ along }) => along >= metres);
	if (next < 1) {
		return corners.at(next)?.point ?? [0, 0];
	}
	const [from, to] = [corners[next - 1], corners[next]];
	const share = (metres - from.along) / (to.along - from.along);
	return [
		from.point[0] + (to.point[0] - from.point[0]) * share,
		from.point[1] + (to.point[1] - from.point[1]) * share,
	];
};
