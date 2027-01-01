import { useRouter } from "expo-router";

import { StationPicker } from "@/components/trip/station-picker";

/** Every station, when the one they go to isn't on the first list. */
export default function ToScreen() {
	const router = useRouter();

	return (
		<StationPicker
			onPick={({ id }) =>
				router.push({ params: { to: id }, pathname: "/trip/from" })
			}
			question={["Where do", "you go?"]}
		/>
	);
}
