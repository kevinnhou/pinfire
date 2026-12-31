/** Which lines count as serving a station, given which days they actually call. */

import type { Station } from "../lib/stations";

/** Lines the timetable rule gets wrong, by station ID. */
const NOT_SERVED: Record<string, readonly string[]> = {
	// Olympic Park: T1 trains call during events and trackwork only.
	"212710": ["T1"],
};

const MIN_SHARE_OF_WEEKDAYS = 0.5;
const MIN_CALLS_PER_DAY = 6;
const SATURDAY = 6;
const SUNDAY = 0;

export const toDateKey = (date: Date): string =>
	date.toISOString().slice(0, 10).replaceAll("-", "");

const isWeekday = (date: Date): boolean => {
	const day = date.getUTCDay();
	return day !== SATURDAY && day !== SUNDAY;
};

/**
 * Trackwork and diversions put trains at stations their line doesn't normally
 * serve, so a line must call often enough, on enough weekdays, to count.
 * Weekends are ignored: that is when most trackwork happens.
 *
 * @param callsByDate calls at one station by one line, keyed `YYYYMMDD`
 * @param window the dates to judge, at UTC midnight
 */
export const isRegularService = (
	callsByDate: ReadonlyMap<string, number>,
	window: readonly Date[]
): boolean => {
	const weekdays = window.filter(isWeekday);
	let daysServed = 0;
	let calls = 0;
	for (const date of weekdays) {
		const today = callsByDate.get(toDateKey(date)) ?? 0;
		daysServed += today > 0 ? 1 : 0;
		calls += today;
	}

	return (
		daysServed > 0 &&
		daysServed / weekdays.length >= MIN_SHARE_OF_WEEKDAYS &&
		calls / daysServed >= MIN_CALLS_PER_DAY
	);
};

export function applyLineOverrides(stations: Map<string, Station>): void {
	for (const [id, removed] of Object.entries(NOT_SERVED)) {
		const station = stations.get(id);
		const unused = removed.filter((line) => !station?.lines.includes(line));
		if (unused.length > 0) {
			console.warn(`Override no longer needed: ${id} ${unused.join(", ")}`);
		}
		if (station) {
			station.lines = station.lines.filter((line) => !removed.includes(line));
		}
	}

	const unserved = [...stations.values()].filter(
		({ lines }) => lines.length === 0
	);
	if (unserved.length) {
		throw new Error(
			`No regular line after overrides at: ${unserved.map(({ name }) => name).join(", ")}`
		);
	}
}
