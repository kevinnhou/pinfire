import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";
import { create } from "zustand";

import type { Settings } from "../lib/settings";
import { readSettings } from "../lib/settings";

interface SettingsState extends Settings {
	change: (settings: Partial<Settings>) => void;
}

const KEY = "settings";
// A Live Activity can start the app while the phone is locked.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

const load = () => readSettings(SecureStore.getItem(KEY, OPTIONS));

const loadAtLaunch = () => {
	try {
		return load();
	} catch {
		// The phone won't give them up yet. `change` reads them again.
		return readSettings(null);
	}
};

/** What the rider prefers, kept on the phone. */
export const useSettings = create<SettingsState>()((set) => ({
	...loadAtLaunch(),
	change: (settings) => {
		try {
			// Reads first, so a failed read can't wipe what was saved, and saves
			// before showing, so the page never shows what wasn't kept.
			const changed = { ...load(), ...settings };
			SecureStore.setItem(KEY, JSON.stringify(changed), OPTIONS);
			set(changed);
		} catch {
			Alert.alert("Couldn't save that setting", "Try again in a moment.");
		}
	},
}));
