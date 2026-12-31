import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Settings } from "@/lib/settings";
import { readSettings } from "@/lib/settings";

interface SettingsState extends Settings {
	change: (settings: Partial<Settings>) => void;
}

// A Live Activity can start the app while the phone is locked.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

const storage = createJSONStorage<Settings>(() => ({
	getItem: (key) => SecureStore.getItem(key, OPTIONS),
	removeItem: (key) => SecureStore.deleteItemAsync(key, OPTIONS),
	setItem: (key, value) => SecureStore.setItemAsync(key, value, OPTIONS),
}));

/** What the rider prefers, kept on the phone. */
export const useSettings = create<SettingsState>()(
	persist(
		(set) => ({
			...readSettings(undefined),
			change: (settings) => set(settings),
		}),
		{
			merge: (saved, current) => ({ ...current, ...readSettings(saved) }),
			name: "settings",
			partialize: ({ change: _, ...settings }) => settings,
			storage,
		}
	)
);
