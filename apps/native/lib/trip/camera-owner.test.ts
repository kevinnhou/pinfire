import { expect, it } from "vitest";

import type { Owner } from "./camera-owner";
import { ownerFor } from "./camera-owner";

const NEW: Owner = { by: "nobody" };
const TOUCHED: Owner = { by: "rider", subject: "home work" };

it("gives the app the map when there's a trip to show", () => {
	expect(ownerFor(NEW, "home work").by).toBe("app");
	expect(ownerFor({ by: "rider" }, "home work").by).toBe("app");
});

it("leaves the map with a rider who's touched it, until the trip changes", () => {
	expect(ownerFor(TOUCHED, "home work").by).toBe("rider");
	expect(ownerFor(TOUCHED, "home gym").by).toBe("app");
});

it("lets the app aim again while the rider hasn't touched the map", () => {
	const owner = ownerFor(NEW, "home work");
	expect(ownerFor(owner, "home work").by).toBe("app");
});

it("shows the same trip again after it's been closed", () => {
	const closed = ownerFor(TOUCHED, undefined);
	expect(ownerFor(closed, "home work").by).toBe("app");
});

it("is nobody's only until there's been a trip", () => {
	expect(ownerFor(NEW, undefined).by).toBe("nobody");
	expect(ownerFor(ownerFor(NEW, "home work"), undefined).by).toBe("app");
});
