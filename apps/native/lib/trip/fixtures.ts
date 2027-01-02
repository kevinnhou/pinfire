/** A made-up timetable from Hornsby to Martin Place, for testing plans. */
import type { Journey, Ride } from "@pinfire/trips/journey";
import type { Find } from "./find-journeys";

export const HORNSBY = "207720";
export const CHATSWOOD = "206710";
export const MARTIN_PLACE = "200030";

/** A moment on Monday 4 January 2027. */
export const at = (time: string): number =>
	Date.parse(`2027-01-04T${time.length > 5 ? time : `${time}:00`}+11:00`);

interface RideTimes {
	from?: string;
	line?: string;
	mode?: Ride["mode"];
	platform?: string;
	to?: string;
}

export const ride = (
	departs: string,
	arrives: string,
	{
		from = HORNSBY,
		line = "T1",
		mode = "train",
		platform = "Platform 3",
		to = MARTIN_PLACE,
	}: RideTimes = {}
): Ride => ({
	arrives: at(arrives),
	departs: at(departs),
	from,
	line,
	mode,
	platform,
	stops: [],
	to,
});

export const journey = (...legs: Ride[]): Journey => ({
	arrives: Math.max(...legs.map((leg) => leg.arrives)),
	departs: Math.min(...legs.map((leg) => leg.departs)),
	legs,
});

/** With a change at Chatswood. */
export const changing = (
	departs: string,
	reaches: string,
	leaves: string,
	arrives: string
): Journey =>
	journey(
		ride(departs, reaches, { to: CHATSWOOD }),
		ride(leaves, arrives, {
			from: CHATSWOOD,
			line: "M1",
			mode: "metro",
			platform: "Platform 2",
		})
	);

/** Answers like Trip Planner: up to six, the closest to the time. */
export const timetable =
	(journeys: readonly Journey[]): Find =>
	({ at: time, from, kind, to }) => {
		const between = journeys.filter(
			({ legs }) => legs[0].from === from && legs.at(-1)?.to === to
		);
		return Promise.resolve(
			kind === "arrive-by"
				? between.filter(({ arrives }) => arrives <= time).slice(-6)
				: between.filter(({ departs }) => departs >= time).slice(0, 6)
		);
	};
