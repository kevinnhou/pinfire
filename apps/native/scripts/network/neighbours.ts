/** Finds the track running alongside a point. */

import type { Vec } from "../../lib/track";
import { between } from "../../lib/track";
import { dot, headingAt, radians } from "./geometry";

const CELL_METRES = 200;
const PARALLEL = Math.cos(radians(32));
/** A path near itself this many samples away has come round a loop. */
export const LOOP_SAMPLES = 60;
const HEADING_REACH = 4;

export interface Neighbour {
	/** -1 when it runs the other way. */
	facing: 1 | -1;
	index: number;
	metres: number;
	path: number;
}

const cellOf = (metres: number): number => Math.floor(metres / CELL_METRES);

export class Neighbours {
	readonly #cells = new Map<string, { index: number; path: number }[]>();
	readonly #paths: readonly (readonly Vec[])[];

	constructor(paths: readonly (readonly Vec[])[]) {
		this.#paths = paths;
		for (const [path, points] of paths.entries()) {
			for (const [index, [east, north]] of points.entries()) {
				const key = `${cellOf(east)},${cellOf(north)}`;
				const cell = this.#cells.get(key) ?? [];
				this.#cells.set(key, cell);
				cell.push({ index, path });
			}
		}
	}

	*#within(point: Vec, metres: number) {
		const reach = Math.ceil(metres / CELL_METRES);
		const [column, row] = [cellOf(point[0]), cellOf(point[1])];
		for (let x = column - reach; x <= column + reach; x += 1) {
			for (let y = row - reach; y <= row + reach; y += 1) {
				yield* this.#cells.get(`${x},${y}`) ?? [];
			}
		}
	}

	/** The closest parallel sample on each path within reach of this one. */
	of(path: number, index: number, metres: number): Neighbour[] {
		const point = this.#paths[path][index];
		const heading = headingAt(this.#paths[path], index, HEADING_REACH);
		const closest = new Map<number, Neighbour>();
		for (const other of this.#within(point, metres)) {
			if (other.path === path && Math.abs(other.index - index) < LOOP_SAMPLES) {
				continue;
			}
			const points = this.#paths[other.path];
			const apart = between(point, points[other.index]);
			if (apart > (closest.get(other.path)?.metres ?? metres)) {
				continue;
			}
			const along = dot(heading, headingAt(points, other.index, HEADING_REACH));
			if (Math.abs(along) >= PARALLEL) {
				closest.set(other.path, {
					...other,
					facing: along > 0 ? 1 : -1,
					metres: apart,
				});
			}
		}
		return [...closest.values()];
	}
}
