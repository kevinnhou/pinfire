export const clamp = (value: number, least: number, most: number): number => {
	"worklet";
	return Math.max(least, Math.min(most, value));
};

export const mix = (from: number, to: number, share: number): number => {
	"worklet";
	return from + (to - from) * share;
};

/** Starts and ends gently. */
export const ease = (share: number): number => {
	"worklet";
	const k = clamp(share, 0, 1);
	return k * k * (3 - 2 * k);
};

/**
 * Three moving averages in a row, which is close to a Gaussian blur. `past`
 * gives the value beyond an end, from the end and its mirror image.
 */
export const blurred = (
	values: readonly number[],
	reach: number,
	past: (end: number, mirrored: number) => number
): number[] => {
	const last = values.length - 1;
	let current = [...values];
	for (let pass = 0; pass < 3 && reach > 0; pass += 1) {
		const before = current;
		const valueAt = (index: number) => {
			if (index < 0) {
				return past(before[0], before[Math.min(-index, last)]);
			}
			return index > last
				? past(before[last], before[Math.max(0, 2 * last - index)])
				: before[index];
		};
		let sum = 0;
		for (let i = -reach; i <= reach; i += 1) {
			sum += valueAt(i);
		}
		current = before.map((_, i) => {
			const average = sum / (2 * reach + 1);
			sum += valueAt(i + reach + 1) - valueAt(i - reach);
			return average;
		});
	}
	return current;
};
