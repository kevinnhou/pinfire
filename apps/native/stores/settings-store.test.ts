import { beforeEach, describe, expect, it, vi } from "vitest";

const { addEventListener, alert, getItem, setItem } = vi.hoisted(() => ({
	addEventListener: vi.fn(),
	alert: vi.fn(),
	getItem: vi.fn<() => string | null>(),
	setItem: vi.fn(),
}));
vi.mock("expo-secure-store", () => ({
	AFTER_FIRST_UNLOCK: 0,
	getItem,
	setItem,
}));
vi.mock("react-native", () => ({
	Alert: { alert },
	AppState: { addEventListener },
}));

const fail = () => {
	throw new Error("The keychain is locked");
};

/** The store as it is after a launch. */
const launch = async () => {
	vi.resetModules();
	const { changeSettings, useSettings } = await import("./settings-store");
	return { change: changeSettings, getState: useSettings.getState };
};

const lastSaved = () => JSON.parse(setItem.mock.lastCall?.[1]);

describe("useSettings", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		getItem.mockReturnValue(JSON.stringify({ earliness: 7 }));
	});

	it("saves a change beside what was there", async () => {
		const settings = await launch();
		settings.change({ intercity: false });
		expect(settings.getState()).toMatchObject({
			earliness: 7,
			intercity: false,
		});
		expect(lastSaved()).toEqual({ earliness: 7, intercity: false });
	});

	it("reads again when the app opens after a locked launch", async () => {
		getItem.mockImplementationOnce(fail);
		const settings = await launch();
		expect(settings.getState().earliness).toBe(2);
		addEventListener.mock.lastCall?.[1]("active");
		expect(settings.getState().earliness).toBe(7);
	});

	it("shows what was saved instead of changing it unseen", async () => {
		getItem.mockImplementationOnce(fail);
		const settings = await launch();
		settings.change({ earliness: 3 });
		expect(settings.getState().earliness).toBe(7);
		expect(setItem).not.toHaveBeenCalled();
		expect(alert).toHaveBeenCalledOnce();
	});

	it("changes nothing when it still can't read", async () => {
		getItem.mockImplementation(fail);
		const settings = await launch();
		settings.change({ intercity: false });
		expect(settings.getState().intercity).toBe(true);
		expect(setItem).not.toHaveBeenCalled();
		expect(alert).toHaveBeenCalledOnce();
	});

	it("doesn't show a change it couldn't save", async () => {
		setItem.mockImplementation(fail);
		const settings = await launch();
		settings.change({ intercity: false });
		expect(settings.getState().intercity).toBe(true);
		expect(alert).toHaveBeenCalledOnce();
	});
});
