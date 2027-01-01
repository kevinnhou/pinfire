import { MINUTE_MS, toSydney } from "@pinfire/trips/sydney-time";

/** The minute a moment falls in, which is all a rider sees of it. */
export const minuteOf = (at: number): number => {
	"worklet";
	return Math.floor(at / 60_000);
};

/** How many minutes apart two moments look on a clock. */
export const minutesBetween = (from: number, to: number): number =>
	minuteOf(to) - minuteOf(from);

/** What Sydney's clocks show, such as 7:50. */
export const clockTime = (at: number): string => {
	const clock = new Date(toSydney(minuteOf(at) * MINUTE_MS));
	const hour = (clock.getUTCHours() + 11) % 12;
	return `${hour + 1}:${String(clock.getUTCMinutes()).padStart(2, "0")}`;
};
