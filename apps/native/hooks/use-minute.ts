import { MINUTE_MS } from "@pinfire/trips/sydney-time";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

const CHECK_EVERY_MS = 10_000;

const thisMinute = () => Date.now() - (Date.now() % MINUTE_MS);

/** The start of the current minute. Only draws again when that changes. */
export function useMinute(): number {
	const [minute, setMinute] = useState(thisMinute);

	useEffect(() => {
		const check = () => setMinute(thisMinute());
		const timer = setInterval(check, CHECK_EVERY_MS);
		// Timers stop while the app is away.
		const subscription = AppState.addEventListener("change", check);
		return () => {
			clearInterval(timer);
			subscription.remove();
		};
	}, []);

	return minute;
}
