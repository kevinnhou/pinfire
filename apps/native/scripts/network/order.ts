/** Chooses which side of each other lines run, so they cross as little as possible. */

import type { Vec } from "../../lib/track";
import type { Corridors, Stretch } from "./corridors";
import { cross, headingAt, minus } from "./geometry";
import type { Track } from "./merge";

const CROSSING_COST = 3;
/** Leaving on the far side crosses too, but over a junction it reads fine. */
const LEAVING_COST = 1;
/** T1 and T3 are nearly the same orange. */
const LOOKALIKE_COST = 0.6;
const LOOKALIKES = ["T1", "T3"] as const;

/** How far past a fork to look, in samples, to see which way each line went. */
const FORK_LOOKAHEAD = 36;
const FORK_MIN_METRES = 60;
const HEADING_REACH = 6;

/** Two lines that should keep the same sides in both corridors. */
interface Crossing {
	corridors: [number, number];
	/** -1 when the two corridors point opposite ways. */
	facing: 1 | -1;
	lines: [string, string];
}

/** Two lines that part ways at the end of a corridor. */
interface Fork {
	corridor: number;
	left: string;
	right: string;
}

const lineOf = (tracks: readonly Track[], stretch: Stretch) =>
	tracks[stretch.path].line;

/** Where a line has got to, a little past the end of a stretch. */
const pastEnd = (
	tracks: readonly Track[],
	stretch: Stretch,
	step: 1 | -1
): Vec | undefined => {
	const end = step > 0 ? stretch.last : stretch.first;
	return tracks[stretch.path].points[end + step * FORK_LOOKAHEAD];
};

const findCrossings = (
	tracks: readonly Track[],
	{ lines, stretches }: Corridors
): Crossing[] => {
	const crossings = new Map<string, Crossing>();
	for (const stretch of stretches.flatMap((along) => along.slice(1))) {
		const along = stretches[stretch.path];
		const previous = along[along.indexOf(stretch) - 1];
		const line = lineOf(tracks, stretch);
		const corridors: [number, number] = [previous.corridor, stretch.corridor];
		for (const other of lines[previous.corridor]) {
			if (other !== line && lines[stretch.corridor].includes(other)) {
				const pair: [string, string] =
					line < other ? [line, other] : [other, line];
				const key = `${corridors.toSorted((a, b) => a - b)} ${pair}`;
				crossings.set(key, {
					corridors,
					facing: previous.facing === stretch.facing ? 1 : -1,
					lines: pair,
				});
			}
		}
	}
	return [...crossings.values()];
};

/** Which way a line leaves the end of a stretch, and where it gets to. */
interface Exit {
	/** Along the corridor, whichever way the path runs. */
	heading: Vec;
	line: string;
	/** The corridor it goes on to. */
	next: number;
	past: Vec;
	point: Vec;
	step: 1 | -1;
	stretch: Stretch;
}

const exitsOf = (
	tracks: readonly Track[],
	{ stretches }: Corridors
): Exit[] => {
	const exits: Exit[] = [];
	for (const [path, along] of stretches.entries()) {
		const { line, points } = tracks[path];
		for (const [i, stretch] of along.entries()) {
			for (const step of [1, -1] as const) {
				const next = along[i + step]?.corridor;
				const past = pastEnd(tracks, stretch, step);
				if (next !== undefined && past) {
					const end = step > 0 ? stretch.last : stretch.first;
					const [east, north] = headingAt(points, end, HEADING_REACH);
					exits.push({
						heading: [east * stretch.facing, north * stretch.facing],
						line,
						next,
						past,
						point: points[end],
						step,
						stretch,
					});
				}
			}
		}
	}
	return exits;
};

const findForks = (tracks: readonly Track[], corridors: Corridors): Fork[] => {
	const all = corridors.stretches.flat();
	/** Where another line in the same corridor gets to, past the same end. */
	const otherPast = (other: string, { step, stretch }: Exit) =>
		all
			.filter(
				(candidate) =>
					candidate.corridor === stretch.corridor &&
					lineOf(tracks, candidate) === other
			)
			.map((candidate) =>
				pastEnd(
					tracks,
					candidate,
					candidate.facing === stretch.facing ? step : (-step as 1 | -1)
				)
			)
			.find((point) => point !== undefined);

	const forks = new Map<string, Fork>();
	for (const exit of exitsOf(tracks, corridors)) {
		const { heading, line, next, past, point, step, stretch } = exit;
		const { corridor, facing } = stretch;
		const leaving = corridors.lines[corridor].filter(
			(other) => other !== line && !corridors.lines[next].includes(other)
		);
		for (const other of leaving) {
			const theirs = otherPast(other, exit);
			const leftBy = theirs
				? cross(heading, minus(past, point)) -
					cross(heading, minus(theirs, point))
				: 0;
			if (Math.abs(leftBy) >= FORK_MIN_METRES) {
				const [left, right] = leftBy > 0 ? [line, other] : [other, line];
				const key = `${corridor} ${step * facing} ${[line, other].sort()}`;
				forks.set(key, { corridor, left, right });
			}
		}
	}
	return [...forks.values()];
};

const lookalikeCost = (order: readonly string[]): number => {
	const [a, b] = LOOKALIKES.map((line) => order.indexOf(line));
	return a >= 0 && b >= 0 && Math.abs(a - b) === 1 ? LOOKALIKE_COST : 0;
};

/** The same numbers every run, so a rebuild with the same track changes nothing. */
const seededRandom = (): (() => number) => {
	let state = 7;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
};

const TRIES = 150_000;
const START_HEAT = 2.5;
const END_HEAT = 0.01;

/**
 * Each corridor's lines from left to right, looking along it.
 *
 * Simulated annealing: moves one line at a time, or flips a whole corridor. It
 * accepts some worse orders early on, as fixing one corridor at a time gets
 * stuck with lines swapping sides at Central.
 */
export const orderLines = (
	tracks: readonly Track[],
	corridors: Corridors
): string[][] => {
	const crossings = findCrossings(tracks, corridors);
	const forks = findForks(tracks, corridors);
	const orders = corridors.lines.map((lines) => [...lines]);

	const isLeft = (corridor: number, [a, b]: readonly [string, string]) =>
		orders[corridor].indexOf(a) < orders[corridor].indexOf(b);
	const totalCost = (): number => {
		let cost = 0;
		for (const order of orders) {
			cost += lookalikeCost(order);
		}
		for (const { corridor, left, right } of forks) {
			cost += isLeft(corridor, [left, right]) ? 0 : LEAVING_COST;
		}
		for (const { corridors: ends, facing, lines } of crossings) {
			const isKept = isLeft(ends[0], lines) === isLeft(ends[1], lines);
			cost += isKept === facing > 0 ? 0 : CROSSING_COST;
		}
		return cost;
	};

	const random = seededRandom();
	const pick = (count: number) => Math.floor(random() * count);
	const shared = [...orders.keys()].filter((i) => orders[i].length > 1);
	let cost = totalCost();
	let best = orders.map((order) => [...order]);
	let bestCost = cost;
	for (let i = 0; shared.length > 0 && i < TRIES; i += 1) {
		const heat = START_HEAT * (1 - i / TRIES) + END_HEAT;
		const corridor = shared[pick(shared.length)];
		const before = orders[corridor];
		if (random() < 0.2) {
			orders[corridor] = before.toReversed();
		} else {
			const from = pick(before.length);
			const to = pick(before.length);
			orders[corridor] = before
				.toSpliced(from, 1)
				.toSpliced(to, 0, before[from]);
		}
		const next = totalCost();
		if (next <= cost || random() < Math.exp((cost - next) / heat)) {
			cost = next;
			if (cost < bestCost) {
				bestCost = cost;
				best = orders.map((order) => [...order]);
			}
		} else {
			orders[corridor] = before;
		}
	}
	return best;
};
