import { MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";

/** The minute a moment falls in, which is all a rider sees of it. */
export const minuteOf = (at: number): number => {
	"worklet";
	return Math.floor(at / 60_000);
};

/** How many minutes apart two moments look on a clock. */
export const minutesBetween = (from: number, to: number): number =>
	minuteOf(to) - minuteOf(from);

let is24Hour = false;

/** Follows the phone's 24-Hour Time setting. For launch, before any time shows. */
export const setClock = (clock: { is24Hour: boolean }): void => {
	({ is24Hour } = clock);
};

/** Minutes after midnight as the phone's clock shows them: 7:50, or 07:50. */
export const timeOfDay = (minutes: number): string => {
	const hour = Math.floor(minutes / 60);
	const shown = is24Hour
		? String(hour).padStart(2, "0")
		: ((hour + 11) % 12) + 1;
	return `${shown}:${String(minutes % 60).padStart(2, "0")}`;
};

/** With am or pm if the clock needs it, for when the rider picks a time. */
export const pickedTime = (minutes: number): string => {
	const time = timeOfDay(minutes);
	return is24Hour ? time : `${time}\u00A0${minutes < 12 * 60 ? "am" : "pm"}`;
};

const DAY_MS = 24 * 60 * MINUTE_MS;

/** Counts Sydney's days, to tell how far apart two moments are. */
export const dayOf = (at: number): number => Math.floor(toSydney(at) / DAY_MS);

/** How many minutes after midnight it is in Sydney. */
export const minuteOfDay = (at: number): number => {
	const clock = new Date(toSydney(minuteOf(at) * MINUTE_MS));
	return clock.getUTCHours() * 60 + clock.getUTCMinutes();
};

/** The time in Sydney, such as 7:50. */
export const clockTime = (at: number): string => timeOfDay(minuteOfDay(at));
