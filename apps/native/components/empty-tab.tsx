/** A tab with nothing in it yet: the map, and a sheet with its name. */
import { BottomSheetView } from "@gorhom/bottom-sheet";
import { Text } from "react-native";

import { MapSheet } from "@/components/map-sheet";
import { useCurrentPosition } from "@/hooks/use-current-position";

interface Props {
	note?: string;
	title: string;
}

export function EmptyTab({ note, title }: Props) {
	const location = useCurrentPosition();

	return (
		<MapSheet
			position={location.status === "found" ? location.position : undefined}
			title={title}
		>
			<BottomSheetView>
				{note ? (
					<Text className="text-muted font-aside px-5 py-1 text-[19px]">
						{note}
					</Text>
				) : null}
			</BottomSheetView>
		</MapSheet>
	);
}
