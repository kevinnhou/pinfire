/** Letter widths, as a share of the type size. Rounded up, so a word always fits. */
const NARROW_LETTER = 0.34;
const OTHER_LETTER = 0.62;
const NARROW = /[Ifijlrt-]/u;

/** How wide some text is, as a share of its type size. Never less than it is. */
export const textWidth = (text: string): number => {
	let width = 0;
	for (const letter of text) {
		width += NARROW.test(letter) ? NARROW_LETTER : OTHER_LETTER;
	}
	return width;
};

/**
 * The size at which each word of a name fits the width. iOS shrinks a name on
 * one line by itself, but on two it would split a long word instead.
 */
export function wrappedNameSize(
	name: string,
	width: number,
	largest: number
): number {
	const widest = Math.max(...name.split(" ").map(textWidth));
	return Math.min(largest, width / widest);
}
