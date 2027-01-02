import { useState } from "react";

import { useStage } from "@/stores/draft-store";

/**
 * Which end of the trip to pick next, and a count that goes up each time one is
 * asked for, even the same one again. The last stays once there's nothing left to
 * pick, as the question is on its way off the screen.
 */
export function useQuestion() {
	const step = useStage((stage) =>
		stage.name === "planning" ? null : stage.missing
	);
	const [last, setLast] = useState(() => ({
		asked: step,
		count: 0,
		step: step ?? "to",
	}));
	if (step !== last.asked) {
		setLast({
			asked: step,
			count: step ? last.count + 1 : last.count,
			step: step ?? last.step,
		});
	}
	return last;
}
