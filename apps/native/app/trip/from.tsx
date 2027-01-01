import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";

import { StationPicker } from "@/components/trip/station-picker";
import { useCurrentPosition } from "@/hooks/use-current-position";
import { isStation, stationName } from "@/lib/playback/stations";

/** Where the trip starts. Asks for the rider's location, to put theirs first. */
export default function FromScreen() {
	const router = useRouter();
	const { to } = useLocalSearchParams<{ to?: string }>();
	const { current } = useCurrentPosition({ canAsk: true });

	// A link from outside the app can have anything in it.
	if (!(to && isStation(to))) {
		return <Redirect href="/" />;
	}
	return (
		<>
			<Stack.Screen options={{ title: `To ${stationName(to)}` }} />
			<StationPicker
				except={to}
				onPick={({ id }) =>
					router.push({ params: { from: id, to }, pathname: "/trip/plan" })
				}
				position={current.status === "found" ? current.position : undefined}
				question={["And from", "where?"]}
			/>
		</>
	);
}
