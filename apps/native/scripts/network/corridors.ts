/** Splits merged paths into corridors: stretches one set of lines shares. */

import type { Track } from "./merge";
import type { Neighbour } from "./neighbours";
import { Neighbours } from "./neighbours";

/** Merged paths this close are the same track. */
const TOGETHER_METRES = 32;
/** Samples either side that vote on who's alongside, so crossings don't count. */
const VOTE_REACH = 12;
/** Shorter stretches join the longer one beside them. */
const MIN_SAMPLES = 15;
/** Samples that must agree before two stretches count as the same corridor. */
const MIN_AGREEMENT = 4;

/** One path's trip along a corridor, from sample `first` to `last`. */
export interface Stretch {
	corridor: number;
	/** -1 when the path runs against the corridor's own direction. */
	facing: 1 | -1;
	first: number;
	last: number;
	path: number;
}

export interface Corridors {
	/** The lines in each corridor, sorted by name. */
	lines: string[][];
	/** Every path's stretches, in order along it. */
	stretches: Stretch[][];
}

interface Piece {
	first: number;
	last: number;
	/** The lines alongside, sorted and joined. */
	lines: string;
	path: number;
}

const linesAlongside = (
	tracks: readonly Track[],
	neighbours: Neighbours,
	path: number
): string[] => {
	const { line, points } = tracks[path];
	const seen = points.map(
		(_, i) =>
			new Set([
				line,
				...neighbours
					.of(path, i, TOGETHER_METRES)
					.map((near) => tracks[near.path].line),
			])
	);
	return seen.map((_, i) => {
		const voters = seen.slice(Math.max(0, i - VOTE_REACH), i + VOTE_REACH + 1);
		const votes = new Map<string, number>();
		for (const id of voters.flatMap((ids) => [...ids])) {
			votes.set(id, (votes.get(id) ?? 0) + 1);
		}
		return [...votes]
			.filter(([, count]) => count > voters.length / 2)
			.map(([id]) => id)
			.sort()
			.join();
	});
};

const joinEqual = (pieces: readonly Piece[]): Piece[] => {
	const merged: Piece[] = [];
	for (const piece of pieces) {
		const previous = merged.at(-1);
		if (previous?.lines === piece.lines) {
			previous.last = piece.last;
		} else {
			merged.push({ ...piece });
		}
	}
	return merged;
};

const samplesIn = (piece?: Piece): number =>
	piece ? piece.last - piece.first + 1 : 0;

const absorbSlivers = (pieces: readonly Piece[]): Piece[] => {
	let rest = [...pieces];
	while (true) {
		const i = rest.findIndex((piece) => samplesIn(piece) < MIN_SAMPLES);
		if (i < 0 || rest.length === 1) {
			return rest;
		}
		const into =
			samplesIn(rest[i - 1]) >= samplesIn(rest[i + 1]) ? i - 1 : i + 1;
		rest[i] = { ...rest[i], lines: rest[into].lines };
		rest = joinEqual(rest);
	}
};

interface Link {
	facing: 1 | -1;
	to: number;
}

/** Pairs the pieces that different paths cut from the same corridor. */
const linkPieces = (
	pieces: readonly Piece[],
	neighbours: Neighbours
): Link[][] => {
	const byPath = Map.groupBy(pieces.keys(), (i) => pieces[i].path);
	const pieceAt = ({ index, path }: Neighbour): number | undefined =>
		byPath
			.get(path)
			?.find((i) => index >= pieces[i].first && index <= pieces[i].last);

	/** How far each other piece agrees that it runs with this one, or against. */
	const votesOf = ({ first, last, lines, path }: Piece) => {
		const votes = new Map<number, number>();
		for (let i = first; i <= last; i += 1) {
			for (const near of neighbours.of(path, i, TOGETHER_METRES)) {
				const to = pieceAt(near);
				if (to !== undefined && pieces[to].lines === lines) {
					votes.set(to, (votes.get(to) ?? 0) + near.facing);
				}
			}
		}
		return votes;
	};

	const links: Link[][] = pieces.map(() => []);
	for (const [from, piece] of pieces.entries()) {
		for (const [to, vote] of votesOf(piece)) {
			if (Math.abs(vote) >= MIN_AGREEMENT) {
				const facing = vote > 0 ? 1 : -1;
				links[from].push({ facing, to });
				links[to].push({ facing, to: from });
			}
		}
	}
	return links;
};

export const findCorridors = (tracks: readonly Track[]): Corridors => {
	const neighbours = new Neighbours(tracks.map(({ points }) => points));
	const pieces = tracks.flatMap((_, path) =>
		absorbSlivers(
			joinEqual(
				linesAlongside(tracks, neighbours, path).map((alongside, i) => ({
					first: i,
					last: i,
					lines: alongside,
					path,
				}))
			)
		)
	);
	const links = linkPieces(pieces, neighbours);

	// Each unvisited piece starts a corridor, and sets which way it points.
	const lines: string[][] = [];
	const placed = new Map<number, Stretch>();
	for (const [start, piece] of pieces.entries()) {
		if (placed.has(start)) {
			continue;
		}
		const corridor = lines.push(piece.lines.split(",")) - 1;
		const place = (i: number, facing: 1 | -1) => {
			const { first, last, path } = pieces[i];
			placed.set(i, { corridor, facing, first, last, path });
			return { facing, i };
		};
		const queue = [place(start, 1)];
		for (const { facing, i } of queue) {
			for (const link of links[i]) {
				if (!placed.has(link.to)) {
					queue.push(place(link.to, facing === link.facing ? 1 : -1));
				}
			}
		}
	}

	const stretches: Stretch[][] = tracks.map(() => []);
	for (const [, stretch] of [...placed].sort(([a], [b]) => a - b)) {
		stretches[stretch.path].push(stretch);
	}
	return { lines, stretches };
};
