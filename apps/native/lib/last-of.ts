/** The last of a list that's never empty. */
export const lastOf = <T>(items: readonly T[]): T => {
	"worklet";
	const last = items.length - 1;
	return items[last];
};
