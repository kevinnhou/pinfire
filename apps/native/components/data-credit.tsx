import { Linking, Text } from "react-native";

const LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";

/** The credit TfNSW's licence requires, kept as small as it allows. */
export function DataCredit() {
	return (
		<Text
			accessibilityRole="link"
			className="text-muted font-aside py-6 text-center text-[13px]"
			onPress={() => Linking.openURL(LICENCE_URL)}
		>
			Adapted from TfNSW data, CC BY 4.0
		</Text>
	);
}
