import type { RefObject } from "react";
import type { SearchBarCommands } from "react-native-screens";
import { create } from "zustand";

interface SearchField {
	/** The field itself, which iOS draws in the tab bar. */
	field: RefObject<SearchBarCommands | null> | null;
	/** What the list goes by. Sliding down the rail clears it before the field. */
	typed: string;
}

/** What's typed in the Search tab, for the list in the drawer. */
export const useSearch = create<SearchField>()(() => ({
	field: null,
	typed: "",
}));

export const hideKeyboard = () => useSearch.getState().field?.current?.blur();

export const clearSearch = () => {
	hideKeyboard();
	useSearch.getState().field?.current?.clearText();
	useSearch.setState({ typed: "" });
};
