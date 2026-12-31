import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// Lets convex-test find functions with `import.meta.glob`.
		server: { deps: { inline: ["convex-test"] } },
	},
});
