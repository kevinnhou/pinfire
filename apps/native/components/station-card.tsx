/** What a station's card does and says, whatever it looks like. */
import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Pressable, View } from "react-native";

import type { Station } from "@/lib/stations";

/** What VoiceOver reads for a station. */
const describe = ({ lines, name }: Station, distance?: string): string =>
	`${name}, lines ${lines.join(", ")}${distance ? `, ${distance} away` : ""}`;

interface Props {
	children: ReactNode;
	distance?: string;
	/** Makes the card a button. */
	onPress?: (station: Station) => void;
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
	const label = describe(station, distance);

	return onPress ? (
		<Pressable
			accessibilityLabel={label}
			accessibilityRole="button"
			className="active:opacity-60"
			onPress={() => onPress(station)}
			style={style}
		>
			{children}
		</Pressable>
	) : (
		<View accessibilityLabel={label} accessible style={style}>
			{children}
		</View>
	);
}
