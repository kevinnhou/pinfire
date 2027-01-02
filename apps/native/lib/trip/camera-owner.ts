/** Who moves the map: the app, or the rider once they've touched it. */

export interface Owner {
	/** Nobody's until the app has somewhere to go or the rider touches it. */
	by: "app" | "nobody" | "rider";
	/** What the map was last about. Nothing without a trip. */
	subject?: string;
}

/**
 * Something new to look at gives the app the map. Anything else, such as trains
 * arriving for the same trip, leaves it with whoever has it.
 */
export const ownerFor = (owner: Owner, subject: string | undefined): Owner =>
	owner.subject === subject ? owner : { by: "app", subject };
