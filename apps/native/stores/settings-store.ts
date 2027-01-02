import { readSettings, toSave } from "../lib/settings";
import { createPhoneStore } from "./phone-store";

/** What the rider prefers. */
export const { change: changeSettings, store: useSettings } = createPhoneStore({
	failure: "Couldn't save that setting",
	key: "settings",
	read: readSettings,
	toSave,
});
