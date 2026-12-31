import { describe, expect, it } from "vitest";

import { suggest } from "./journey";

const at = (time: string) => Date.parse(`2027-01-04T${time}:00+11:00`);
const journey = (departs: string, arrives: string) => ({
	arrives: at(arrives),
	departs: at(departs),
});

// Tallawong to Newtown. Changing at Epping leaves earlier for the same arrival.
const viaEpping = journey("07:21", "08:25");
const viaCentral = journey("07:33", "08:25");
const later = journey("07:49", "08:52");
const all = [later, viaEpping, viaCentral];

describe("suggest", () => {
	it("leaves as late as it can and still arrives in time", () => {
		expect(suggest(all, "arrive-by", at("09:00"))).toBe(later);
		expect(suggest(all, "arrive-by", at("08:52"))).toBe(later);
		expect(suggest(all, "arrive-by", at("08:51"))).toBe(viaCentral);
	});

	it("never leaves before the time to depart around", () => {
		expect(suggest(all, "depart-around", at("07:33"))).toBe(viaCentral);
		expect(suggest(all, "depart-around", at("07:34"))).toBe(later);
	});

	it("prefers the shorter journey when both arrive together", () => {
		expect(suggest(all, "depart-around", at("07:15"))).toBe(viaCentral);
	});

	it("suggests nothing when nothing fits", () => {
		expect(suggest(all, "arrive-by", at("08:00"))).toBeUndefined();
		expect(suggest(all, "depart-around", at("08:00"))).toBeUndefined();
	});
});
