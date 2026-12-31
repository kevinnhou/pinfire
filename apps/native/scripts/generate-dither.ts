/**
 * Draws the dots that each line's colour fades into next to a station's name:
 * an ordered dither that thins out to the right with a wavy front, in white so
 * the app can tint it. line-bands.tsx mirrors it to fade leftwards, and starts
 * each station somewhere else on the wave, so it's much taller than a card.
 *
 *   bun run generate:dither
 */
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

/** In points. line-bands.tsx draws it at this size. */
const WIDTH = 156;
/** iOS only keeps images under 2 MB once decoded, so not much taller than this. */
const HEIGHT = 352;
const PIXELS_PER_POINT = 3;
/** The side of one dot, in points. */
const DOT = 2;
/** How quickly the dots thin out. Higher clears sooner. */
const FALLOFF = 1.5;
/** How far the fade runs at the wave's furthest crest. Never more than WIDTH. */
const LONGEST = 155;
/** How much shorter it is at the deepest dip. */
const SWING = 100;
/** From a crest to the next dip, on average. */
const TURN = 14;
/** How much crests and dips vary in depth and spacing, 0 (not at all) to 1. */
const CHANCE = 1;
/** Of the first 3,000, the one that keeps neighbouring cards the most different. */
const SEED = 2222;

/** How see-through the dots get, from one side to the other (0 to 1). */
const OUTPUTS: Record<string, (across: number) => number> = {
	"line-dither.png": () => 1,
	// Nearby's dots are magnified, so they'd reach too far behind the name.
	"line-dither-soft.png": (across) => 1 - across,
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
const drawWave = (): number[] => {
	const next = random(SEED);
	const turns: { depth: number; y: number }[] = [];
	for (let y = -TURN; y < HEIGHT + 2 * TURN; ) {
		const side = turns.length % 2 === 0 ? 1 : -1;
		turns.push({ depth: side * (1 - CHANCE * next()), y });
		y += TURN * (1 + CHANCE * (next() * 1.4 - 0.7));
	}
	const depths = Array.from({ length: HEIGHT / DOT }, (_, row) => {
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
		(depth) => LONGEST - (SWING * (crest - depth)) / (crest - dip)
	);
};

const WAVE = drawWave();

const isDot = (x: number, y: number): boolean => {
	const along = (x * DOT) / WAVE[y];
	if (along >= 1) {
		return false;
	}
	const density = 0.92 * (1 - along) ** FALLOFF;
	return density * 64 > bayer(x, y) + 0.5;
};

const chunk = (type: string, data: Uint8Array): Buffer => {
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const checksum = Buffer.alloc(4);
	checksum.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, checksum]);
};

const width = WIDTH * PIXELS_PER_POINT;
const height = HEIGHT * PIXELS_PER_POINT;
const side = DOT * PIXELS_PER_POINT;

const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
// 8 bits a channel, grey with alpha.
header.set([8, 4, 0, 0, 0], 8);

for (const [name, opacity] of Object.entries(OUTPUTS)) {
	// Grey and alpha for each pixel, with a filter byte before each row.
	const pixels = Buffer.alloc(height * (width * 2 + 1));
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const at = y * (width * 2 + 1) + 1 + x * 2;
			pixels[at] = 255;
			pixels[at + 1] = isDot(Math.floor(x / side), Math.floor(y / side))
				? Math.round(255 * opacity(x / width))
				: 0;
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
}
