import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

/** Long enough for an answer that's only passing through to be replaced. */
const SETTLE_MS = 500;

/**
 * Has VoiceOver say some text whenever it changes, wherever the rider is on the
 * screen. iOS ignores `accessibilityLiveRegion`.
 */
export function useAnnounce(text: string) {
	const last = useRef(text);

	useEffect(() => {
		if (text === last.current) {
			return;
		}
		const timer = setTimeout(() => {
			last.current = text;
			AccessibilityInfo.announceForAccessibilityWithOptions(text, {
				queue: true,
			});
		}, SETTLE_MS);
		return () => clearTimeout(timer);
	}, [text]);
}
