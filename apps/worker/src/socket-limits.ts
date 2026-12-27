// How many sockets a room holds open, and who gives one up when there are too many.
//
// Every open seat gets its own copy of every view, so sockets multiply the work of a change.
// Nobody is turned away at a limit: the oldest socket goes instead. A phone that comes back is
// the newest one, and the sockets it left behind on the way are the oldest, so turning the
// newcomer away would lock out exactly the player who is trying to get in.

/**
 * Open sockets one player may have, and the shared screen too. Two tabs, each reconnecting before
 * the room has noticed that its old socket is dead.
 */
export const MAX_SOCKETS_PER_SEAT = 4;
/**
 * Open sockets in one room. A full room at its limit is 36 (eight players and the shared screen,
 * four each), so there is always space left for at least 12 people still typing their name.
 */
export const MAX_SOCKETS_PER_ROOM = 48;
/** The close reason a socket gets when it makes way. The web client waits longer before it retries. */
export const CROWDED = "crowded";
