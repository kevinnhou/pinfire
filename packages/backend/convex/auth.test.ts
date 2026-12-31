/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

// Leaves out multi-dot files: tests, type declarations and config.
const modules = import.meta.glob(["./**/*.{js,ts}", "!./**/*.*.*"]);

test("rejects a signed-out caller asking for the current user", async () => {
	const t = convexTest(schema, modules);

	await expect(t.query(api.auth.getCurrentUser, {})).rejects.toThrow(
		"Unauthenticated"
	);
});
