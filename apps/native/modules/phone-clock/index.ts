/**
 * Whether clocks usually show 14:30 rather than 2:30 pm in the phone's region.
 * Only iOS has a module to ask for the rider's own choice.
 */
export const shows24Hours = (): boolean =>
	new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
		.hour12 === false;
