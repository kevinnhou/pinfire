export const MINUTE_MS = 60_000;

/** The minute a moment falls in, which is all a rider sees of it. */
export const minuteOf = (at: number): number => Math.floor(at / MINUTE_MS);

const HOUR_MS = 60 * MINUTE_MS;
const DAYLIGHT_SAVING_MS = 11 * HOUR_MS;
const STANDARD_MS = 10 * HOUR_MS;

const SYDNEY = new Intl.DateTimeFormat("en-AU", {
	day: "numeric",
	hour: "numeric",
	hourCycle: "h23",
	minute: "numeric",
	month: "numeric",
	second: "numeric",
	timeZone: "Australia/Sydney",
	year: "numeric",
});

/**
 * What Sydney's clocks show at a moment, written as if it were UTC. Read it
 * with `getUTCDay`, `toISOString` and so on, wherever the phone is.
 */
export const toSydney = (at: number): number => {
	const parts = SYDNEY.formatToParts(at);
	const read = (unit: Intl.DateTimeFormatPartTypes) =>
		Number(parts.find(({ type }) => type === unit)?.value);
	return Date.UTC(
		read("year"),
		read("month") - 1,
		read("day"),
		read("hour"),
		read("minute"),
		read("second"),
		at % 1000
	);
};

/**
 * The moment Sydney's clocks show a time. When they go back an hour, the first
 * of the two. When they skip an hour, the same time after the skip.
 */
export const fromSydney = (clock: number): number => {
	const inDaylightSaving = clock - DAYLIGHT_SAVING_MS;
	return toSydney(inDaylightSaving) === clock
		? inDaylightSaving
		: clock - STANDARD_MS;
};
