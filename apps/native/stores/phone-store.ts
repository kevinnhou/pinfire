/** Something the rider owns, kept on the phone and nowhere else. */
import * as SecureStore from "expo-secure-store";
import { Alert, AppState } from "react-native";
import { create } from "zustand";

// A Live Activity can start the app while the phone is locked.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

interface Config<T> {
	/** What to say when a change couldn't be saved. */
	failure: string;
	key: string;
	/** Turns what was saved back into values, or gives the first ones. */
	read: (saved: string | null) => T;
	/** What to store. */
	toSave?: (values: T) => unknown;
}

export const createPhoneStore = <T extends object>({
	failure,
	key,
	read,
	toSave = (values) => values,
}: Config<T>) => {
	/** Until what's saved has been read, nothing may be saved over it. */
	let isLoaded = false;

	const load = (): T => {
		try {
			const saved = read(SecureStore.getItem(key, OPTIONS));
			isLoaded = true;
			return saved;
		} catch {
			// The phone won't give it up yet.
			return read(null);
		}
	};
	const warn = () => {
		Alert.alert(failure, "Try again in a moment.");
		return false;
	};

	const store = create<T>()(load);

	/** Says whether it was saved. The rider has been told if it wasn't. */
	const change = (values: Partial<T>): boolean => {
		if (!isLoaded) {
			store.setState(load());
			return warn();
		}
		const next = { ...store.getState(), ...values };
		try {
			SecureStore.setItem(key, JSON.stringify(toSave(next)), OPTIONS);
		} catch {
			return warn();
		}
		store.setState(next);
		return true;
	};

	// By the time the rider opens the app, the phone is unlocked.
	AppState.addEventListener("change", (state) => {
		if (state === "active" && !isLoaded) {
			store.setState(load());
		}
	});
	return { change, store };
};
