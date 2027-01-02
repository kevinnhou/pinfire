import { defineConfig } from "vitest/config";

export default defineConfig({
	// Finds `@/` the way the app does.
	resolve: { tsconfigPaths: true },
});
