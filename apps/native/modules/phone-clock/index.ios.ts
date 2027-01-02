import { requireNativeModule } from "expo";

const PhoneClock = requireNativeModule<{ shows24Hours: () => boolean }>(
	"PhoneClock"
);

/** Whether the phone shows 14:30 rather than 2:30 pm. */
export const shows24Hours = (): boolean => PhoneClock.shows24Hours();
