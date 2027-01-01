import { MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";

/** The minute a moment falls in, which is all a rider sees of it. */
export const minuteOf = (at: number): number => {
	"worklet";
	return Math.floor(at / 60_000);
};

/** How many minutes apart two moments look on a clock. */
export const minutesBetween = (from: number, to: number): number =>
	minuteOf(to) - minuteOf(from);

/** Minutes after midnight as a clock shows them, such as 7:50. */
export const timeOfDay = (minutes: number): string => {
	const hour = (Math.floor(minutes / 60) + 11) % 12;
	return `${hour + 1}:${String(minutes % 60).padStart(2, "0")}`;
};

/** How many minutes after midnight it is in Sydney. */
export const minuteOfDay = (at: number): number => {
	const clock = new Date(toSydney(minuteOf(at) * MINUTE_MS));
	return clock.getUTCHours() * 60 + clock.getUTCMinutes();
};

/** What Sydney's clocks show, such as 7:50. */
export const clockTime = (at: number): string => timeOfDay(minuteOfDay(at));
