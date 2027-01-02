import { useState } from "react";

import { useStage } from "@/stores/draft-store";

/**
 * The end of a trip to pick next. The last one stays once there's nothing left to
 * pick, as the question is on its way off the screen.
 */
export function useStep(): "from" | "to" {
	const step = useStage((stage) =>
		stage.name === "planning" ? null : stage.missing
	);
	const [last, setLast] = useState(step ?? "to");
	if (step && step !== last) {
		setLast(step);
	}
	return step ?? last;
}
