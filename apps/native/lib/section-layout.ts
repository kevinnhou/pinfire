export interface Cell {
	length: number;
	offset: number;
}

/**
 * Where everything a SectionList counts sits: each section's header, its rows,
 * then its (empty) footer. Lets the list jump to a section it hasn't drawn.
 */
export const sectionCells = (
	rowCounts: readonly number[],
	headerHeight: number,
	rowHeight: number,
	listHeaderHeight = 0
): Cell[] => {
	const cells: Cell[] = [];
	let offset = listHeaderHeight;
	const add = (length: number) => {
		cells.push({ length, offset });
		offset += length;
	};
	for (const rows of rowCounts) {
		add(headerHeight);
		for (let row = 0; row < rows; row += 1) {
			add(rowHeight);
		}
		add(0);
	}
	return cells;
};
