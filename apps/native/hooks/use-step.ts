import { useState } from "react";

import type { Stage } from "@/lib/draft";
import { useStage } from "@/stores/draft-store";

/** The end of a trip there is to pick. None once it has both. */
const stepOf = (stage: Stage) => {
	if (stage.name === "planning") {
		return null;
	}
	return stage.name === "picking" ? stage.missing : "to";
};

/**
 * The end of a trip to pick next. The last one stays once there's nothing left to
 * pick, as the question is on its way off the screen.
 */
export function useStep(): "from" | "to" {
	const step = useStage(stepOf);
	const [last, setLast] = useState(step ?? "to");
	if (step && step !== last) {
		setLast(step);
	}
	return step ?? last;
}
