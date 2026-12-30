import { Stack } from "expo-router";

export default function SearchIndex() {
	return (
		<>
			{/* biome-ignore lint/correctness/noReactNativeRawText: the title component takes a string */}
			<Stack.Screen.Title>Search</Stack.Screen.Title>
			<Stack.SearchBar
				// onChangeText={() => {}}
				placeholder="Search"
				placement="automatic"
			/>
			{/* <ScrollView></ScrollView> */}
		</>
	);
}
