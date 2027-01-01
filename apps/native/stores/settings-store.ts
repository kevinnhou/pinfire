import * as SecureStore from "expo-secure-store";
import { Alert, AppState } from "react-native";
import { create } from "zustand";

import type { Settings } from "../lib/settings";
import { readSettings, toSave } from "../lib/settings";

interface SettingsState extends Settings {
	change: (settings: Partial<Settings>) => void;
}

const KEY = "settings";
// A Live Activity can start the app while the phone is locked.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

/** Until the saved settings are read, nothing may be saved over them. */
let isLoaded = false;

const load = (): Partial<Settings> => {
	try {
		const saved = readSettings(SecureStore.getItem(KEY, OPTIONS));
		isLoaded = true;
		return saved;
	} catch {
		// The phone won't give them up yet.
		return {};
	}
};

const warn = () =>
	Alert.alert("Couldn't save that setting", "Try again in a moment.");

/** What the rider prefers, kept on the phone. */
export const useSettings = create<SettingsState>()((set, get) => ({
	...readSettings(null),
	...load(),
	change: (settings) => {
		if (!isLoaded) {
			set(load());
			warn();
			return;
		}
		const { change: _, ...current } = get();
		try {
			SecureStore.setItem(
				KEY,
				JSON.stringify(toSave({ ...current, ...settings })),
				OPTIONS
			);
			set(settings);
		} catch {
			warn();
		}
	},
}));

// By the time the rider opens the app, the phone is unlocked.
AppState.addEventListener("change", (state) => {
	if (state === "active" && !isLoaded) {
		useSettings.setState(load());
	}
});
