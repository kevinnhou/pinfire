import { usePathname } from "expo-router";
import { useState } from "react";

const TABS = ["/", "/social", "/insights", "/search"] as const;
export type Tab = (typeof TABS)[number];

/** The tab that's open. It stays the same under Settings, which covers them all. */
export function useTab(): Tab {
	const pathname = usePathname();
	const open = TABS.find((tab) => tab === pathname);
	const [last, setLast] = useState<Tab>("/");
	if (open && open !== last) {
		setLast(open);
	}
	return open ?? last;
}
