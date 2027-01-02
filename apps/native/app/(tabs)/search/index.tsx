/** Only the search field. The list it filters is in the drawer. */
import { Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useEffect, useRef } from "react";
import type { SearchBarCommands } from "react-native-screens";

import { DRAWER_FULL, DRAWER_MIDDLE, useDrawer } from "@/components/drawer";
import { hideKeyboard, useSearch } from "@/stores/search-store";

export default function SearchScreen() {
	const drawer = useDrawer();
	const field = useRef<SearchBarCommands>(null);
	const ink = useThemeColor("foreground");

	useEffect(() => {
		useSearch.setState({ field });
		return () => useSearch.setState({ field: null });
	}, []);

	return (
		// iOS puts this field in the tab bar, and focuses it when the tab is picked.
		<Stack.SearchBar
			hideWhenScrolling={false}
			// The list stays usable while the field is in use.
			obscureBackground={false}
			onCancelButtonPress={() => drawer.current?.snapToIndex(DRAWER_MIDDLE)}
			onChangeText={({ nativeEvent }) =>
				useSearch.setState({ typed: nativeEvent.text })
			}
			onFocus={() => drawer.current?.snapToIndex(DRAWER_FULL)}
			onSearchButtonPress={hideKeyboard}
			// Left out, iOS would fill in "Search".
			placeholder=" "
			ref={field}
			tintColor={ink}
		/>
	);
}
