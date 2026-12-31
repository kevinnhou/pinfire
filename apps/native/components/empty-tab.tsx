/** A tab with nothing in it yet: the map, and a sheet with its name. */
import { BottomSheetView } from "@gorhom/bottom-sheet";
import { View } from "react-native";

import { MapSheet } from "@/components/map-sheet";
import { useCurrentPosition } from "@/hooks/use-current-position";

export function EmptyTab({ title }: { title: string }) {
	const location = useCurrentPosition();

	return (
		<MapSheet
			position={location.status === "found" ? location.position : undefined}
			title={title}
		>
			<BottomSheetView>
				<View />
			</BottomSheetView>
		</MapSheet>
	);
}
