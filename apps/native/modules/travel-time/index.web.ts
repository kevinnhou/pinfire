/** Apple's directions have no web version, and the app only ships on phones. */
export const estimateTravelTime = (): Promise<number> =>
	Promise.reject(new Error("There are no travel times on the web"));
