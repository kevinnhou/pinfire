/**
 * Draws the dots that each line's colour fades into next to a station's name:
 * an ordered dither that thins out to the right with a wavy front, in white so
 * the app can tint it. line-bands.tsx mirrors it to fade leftwards on list
 * cards, and starts each station somewhere else on the wave, so it's much
 * taller than a card. Also draws the ramp that Nearby fades its dots out with.
 *
 *   bun run generate:dither
 */
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const PIXELS_PER_POINT = 3;
/** The side of one dot, in points. */
const DOT = 2;
/** From a crest to the next dip, on average. */
const TURN = 14;
/** How much crests and dips vary in depth and spacing, 0 (not at all) to 1. */
const CHANCE = 1;
/** Of the first 3,000, the one that keeps neighbouring cards the most different. */
const SEED = 2222;

/**
 * Sizes are in points, and width and height must match line-bands.tsx. iOS only
 * keeps images under 2 MB once decoded, so they can't be much bigger.
 */
interface Dither {
	/** How quickly the dots thin out. Higher clears sooner. */
	falloff: number;
	height: number;
	/** How far the fade runs at the wave's furthest crest. Never more than width. */
	longest: number;
	/** How see-through the dots get, from one side to the other (0 to 1). */
	opacity: (across: number) => number;
	/** How much shorter the fade is at the deepest dip. */
	swing: number;
	width: number;
}

const DITHERS: Record<string, Dither> = {
	"line-dither.png": {
		falloff: 1.5,
		height: 352,
		longest: 155,
		opacity: () => 1,
		swing: 100,
		width: 156,
	},
	// Nearby's dots run further, and fade as they go.
	"line-dither-nearby.png": {
		falloff: 1.1,
		height: 240,
		longest: 232,
		opacity: (across) => 1 - 0.6 * across,
		swing: 150,
		width: 234,
	},
};

const BAYER_2 = [
	[0, 2],
	[3, 1],
];

/** The order in which the cells of an 8 by 8 block fill up, 0 to 63. */
const bayer = (x: number, y: number): number => {
	let order = 0;
	for (const step of [1, 2, 4]) {
		order =
			order * 4 + BAYER_2[Math.floor(y / step) % 2][Math.floor(x / step) % 2];
	}
	return order;
};

/** The same numbers from 0 to 1 every time, so the image can be redrawn. */
const random = (seed: number) => {
	let state = seed;
	return (): number => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
};

/**
 * How far the fade runs at each row of dots. Crests and dips take turns, so
 * every card shows a wave, but no two are the same depth or distance apart.
 */
const drawWave = ({ height, longest, swing }: Dither): number[] => {
	const next = random(SEED);
	const turns: { depth: number; y: number }[] = [];
	for (let y = -TURN; y < height + 2 * TURN; ) {
		const side = turns.length % 2 === 0 ? 1 : -1;
		turns.push({ depth: side * (1 - CHANCE * next()), y });
		y += TURN * (1 + CHANCE * (next() * 1.4 - 0.7));
	}
	const depths = Array.from({ length: height / DOT }, (_, row) => {
		const after = turns.findIndex(({ y }) => y > row * DOT);
		const from = turns[after - 1];
		const to = turns[after];
		const along = (row * DOT - from.y) / (to.y - from.y);
		const eased = (1 - Math.cos(Math.PI * along)) / 2;
		return from.depth + (to.depth - from.depth) * eased;
	});
	const dip = Math.min(...depths);
	const crest = Math.max(...depths);
	return depths.map(
		(depth) => longest - (swing * (crest - depth)) / (crest - dip)
	);
};

const chunk = (type: string, data: Uint8Array): Buffer => {
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const checksum = Buffer.alloc(4);
	checksum.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, checksum]);
};

/** Grey and alpha, all white, with the alpha (0 to 1) set by `alphaAt`. */
const writePng = (
	name: string,
	width: number,
	height: number,
	alphaAt: (x: number, y: number) => number
): void => {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	// 8 bits a channel, grey with alpha.
	header.set([8, 4, 0, 0, 0], 8);

	// Grey and alpha for each pixel, with a filter byte before each row.
	const pixels = Buffer.alloc(height * (width * 2 + 1));
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const at = y * (width * 2 + 1) + 1 + x * 2;
			pixels[at] = 255;
			pixels[at + 1] = Math.round(255 * alphaAt(x, y));
		}
	}
	const output = new URL(`../assets/images/${name}`, import.meta.url);
	writeFileSync(
		output,
		Buffer.concat([
			Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
			chunk("IHDR", header),
			chunk("IDAT", deflateSync(pixels, { level: 9 })),
			chunk("IEND", Buffer.alloc(0)),
		])
	);
	console.log(`Wrote ${width} by ${height} pixels to ${output.pathname}`);
};

const side = DOT * PIXELS_PER_POINT;

for (const [name, dither] of Object.entries(DITHERS)) {
	const wave = drawWave(dither);
	const width = dither.width * PIXELS_PER_POINT;
	writePng(name, width, dither.height * PIXELS_PER_POINT, (x, y) => {
		const column = Math.floor(x / side);
		const row = Math.floor(y / side);
		const along = (column * DOT) / wave[row];
		const isDot =
			along < 1 &&
			0.92 * (1 - along) ** dither.falloff * 64 > bayer(column, row) + 0.5;
		return isDot ? dither.opacity(x / width) : 0;
	});
}

// Clear on the left to solid on the right, eased at both ends. It's stretched to
// fit, so it needs little detail.
const RAMP_WIDTH = 64;
writePng("name-fade.png", RAMP_WIDTH, 4, (x) => {
	const across = x / (RAMP_WIDTH - 1);
	return across * across * (3 - 2 * across);
});
