/** An empty tab shows only its name in the sheet. */
import { BottomSheetView } from "@gorhom/bottom-sheet";
import { View } from "react-native";

import { MapSheet } from "@/components/map-sheet";

export function EmptyTab({ title }: { title: string }) {
	return (
		<MapSheet title={title}>
			<BottomSheetView>
				<View />
			</BottomSheetView>
		</MapSheet>
	);
}
