import { useEffect, useState } from "react";

/** A value once it has stopped changing for a while. */
export function useSettled<T>(value: T, ms: number): T {
	const [settled, setSettled] = useState(value);

	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), ms);
		return () => clearTimeout(timer);
	}, [ms, value]);

	return settled;
}
