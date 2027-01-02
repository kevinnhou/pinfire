import { z } from "zod";

// Each one is written out in full, as Expo only fills in names it can see.
export const env = z.object({ EXPO_PUBLIC_CONVEX_URL: z.url() }).parse({
	EXPO_PUBLIC_CONVEX_URL: process.env.EXPO_PUBLIC_CONVEX_URL,
});
