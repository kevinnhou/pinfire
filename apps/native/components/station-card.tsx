/** What a station's card does and says, whatever it looks like. */
import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Pressable } from "react-native";

import type { Station } from "@/lib/stations";

/** What VoiceOver reads for a station. */
const describe = ({ lines, name }: Station, distance?: string): string =>
	`${name}, ${lines.length > 1 ? "lines" : "line"} ${lines.join(", ")}${distance ? `, ${distance} away` : ""}`;

interface Props {
	children: ReactNode;
	distance?: string;
	onPress: (station: Station) => void;
	station: Station;
	style: StyleProp<ViewStyle>;
}

export function StationCard({
	children,
	distance,
	onPress,
	station,
	style,
}: Props) {
	return (
		<Pressable
			accessibilityLabel={describe(station, distance)}
			accessibilityRole="button"
			className="active:opacity-60"
			onPress={() => onPress(station)}
			style={style}
		>
			{children}
		</Pressable>
	);
}
