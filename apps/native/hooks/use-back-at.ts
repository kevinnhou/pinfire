import { useEffect, useState } from "react";
import { AppState } from "react-native";

/**
 * When the rider last came back to the app, or 0. iOS cuts off what's on its way
 * while the phone is locked, and can say so after they're back. So anything asked
 * before this that failed is worth asking again.
 */
export function useBackAt(): number {
	const [backAt, setBackAt] = useState(0);

	useEffect(() => {
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				setBackAt(Date.now());
			}
		});
		return () => subscription.remove();
	}, []);

	return backAt;
}
