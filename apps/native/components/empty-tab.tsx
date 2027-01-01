/** An empty tab shows only its name in the sheet. */
import { BottomSheetView } from "@gorhom/bottom-sheet";
import type { ReactNode } from "react";
import { View } from "react-native";

import { MapSheet } from "@/components/map-sheet";

interface Props {
	action?: ReactNode;
	title: string;
}

export function EmptyTab({ action, title }: Props) {
	return (
		<MapSheet action={action} title={title}>
			<BottomSheetView>
				<View />
			</BottomSheetView>
		</MapSheet>
	);
}
