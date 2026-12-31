/**
 * Draws the dots that each line's colour fades into on a station card: an
 * ordered dither that thins out to the right with a wavy front, in white so the
 * app can tint it. station-row.tsx mirrors it to fade leftwards.
 *
 *   bun run generate:dither
 */
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

/** In points. station-row.tsx draws it at this size. */
const WIDTH = 156;
const HEIGHT = 120;
const PIXELS_PER_POINT = 3;
/** The side of one dot, in points. */
const DOT = 2;
/** How quickly the dots thin out. Higher clears sooner. */
const FALLOFF = 1.5;
/** How far the fade runs before the wave stretches or shortens it. */
const FADE = 148;

const OUTPUT = new URL("../assets/images/line-dither.png", import.meta.url);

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

/** The wave: how far the fade runs at this height. Never more than WIDTH. */
const reach = (y: number): number =>
	FADE * (0.82 + 0.16 * Math.sin(y / 11) + 0.07 * Math.sin(y / 4.3 + 2));

const isDot = (x: number, y: number): boolean => {
	const along = (x * DOT) / reach(y * DOT);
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

// Grey and alpha for each pixel, with a filter byte before each row.
const pixels = Buffer.alloc(height * (width * 2 + 1));
for (let y = 0; y < height; y += 1) {
	for (let x = 0; x < width; x += 1) {
		const at = y * (width * 2 + 1) + 1 + x * 2;
		pixels[at] = 255;
		pixels[at + 1] = isDot(Math.floor(x / side), Math.floor(y / side))
			? 255
			: 0;
	}
}

const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
// 8 bits a channel, grey with alpha.
header.set([8, 4, 0, 0, 0], 8);

writeFileSync(
	OUTPUT,
	Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(pixels, { level: 9 })),
		chunk("IEND", Buffer.alloc(0)),
	])
);
console.log(`Wrote ${width} by ${height} pixels to ${OUTPUT.pathname}`);
