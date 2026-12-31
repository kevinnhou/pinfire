/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import schema from "./schema";

// Leaves out multi-dot files: tests, type declarations and config.
const modules = import.meta.glob(["./**/*.{js,ts}", "!./**/*.*.*"]);

// Proves the test setup works. Delete once a real function has a test.
test("runs a function against the schema", async () => {
	const t = convexTest(schema, modules);
	const scheduled = await t.run((ctx) =>
		ctx.db.system.query("_scheduled_functions").collect()
	);

	expect(scheduled).toEqual([]);
});
