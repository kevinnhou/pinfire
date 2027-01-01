"use client";

import { env } from "@pinfire/env/web";
import { Toaster } from "@pinfire/ui/components/sonner";
import { ConvexProvider, ConvexReactClient } from "convex/react";

import { ThemeProvider } from "./theme-provider";

const convex = new ConvexReactClient(env.NEXT_PUBLIC_CONVEX_URL);

export default function Providers({ children }: { children: React.ReactNode }) {
	return (
		<ThemeProvider
			attribute="class"
			defaultTheme="system"
			disableTransitionOnChange
			enableSystem
		>
			<ConvexProvider client={convex}>{children}</ConvexProvider>
			<Toaster richColors />
		</ThemeProvider>
	);
}
