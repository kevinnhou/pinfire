import { Platform, Settings } from "react-native";

/**
 * Whether the phone shows 14:30 rather than 2:30 pm. Intl only knows what's
 * usual for the region, and iOS keeps a rider's own choice apart from that.
 *
 * Apple doesn't allow reading that choice this way in the App Store. Before a
 * release, a native module has to ask `DateFormatter` instead.
 */
export const shows24Hours = (): boolean => {
	if (Platform.OS === "ios") {
		if (Settings.get("AppleICUForce24HourTime")) {
			return true;
		}
		if (Settings.get("AppleICUForce12HourTime")) {
			return false;
		}
	}
	const usual = new Intl.DateTimeFormat(undefined, { hour: "numeric" });
	return usual.resolvedOptions().hour12 === false;
};
