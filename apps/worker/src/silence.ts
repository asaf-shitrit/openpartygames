// When a player who still has an open socket counts as gone.
//
// A phone that freezes, or loses its network without saying so, leaves its socket open. Its pings
// stop, but the runtime answers those without waking the room (`setWebSocketAutoResponse`), so
// nothing tells the room about it: it has to look. It looks from its alarm, and only books one for
// this while a silent phone could be what a running game is waiting for.

/**
 * How long a client may go unheard before its seat counts as gone.
 *
 * An open page pings every 25 seconds (`PING_EVERY_MS`). The slowest healthy client is a tab
 * hidden for five minutes: Chrome then runs its timers once a minute, so its pings come 60
 * seconds apart. A locked phone either still pings at one of those rates or is suspended and
 * sends nothing at all, so past a minute there is only silence, plus 10 seconds for a slow
 * network. Anything under a minute would drop and re-admit that hidden tab over and over.
 *
 * Being wrong is cheap: the client sees its socket close, is back within a second or so, and has
 * its seat, its score and the phase's time again.
 */
export const SILENT_AFTER_MS = 70_000;

/** The close reason a silent socket gets. A client that is still there reconnects as usual. */
export const SILENT = "silent";

/** When a client was last heard. One that never pinged or spoke was heard when it connected. */
export function lastHeard(openedAt: number, frameAt = 0, ping: Date | null = null): number {
  return Math.max(openedAt, frameAt, ping?.getTime() ?? 0);
}

export function isSilent(heardAt: number, now: number): boolean {
  return now - heardAt >= SILENT_AFTER_MS;
}

/**
 * Whether a silent player among these can be holding the others up. When all of them are silent
 * there are no others: most likely the network is out, and dropping everyone would have the game
 * play on past an empty room. They keep their seats until one of them is heard again.
 */
export function someoneWaits(heardAt: number[], now: number): boolean {
  return heardAt.some((at) => !isSilent(at, now));
}

/** When to look again for a silent player among these; null when nobody could be dropped. */
export function nextCheck(heardAt: number[], now: number): number | null {
  if (heardAt.length < 2 || !someoneWaits(heardAt, now)) return null;
  return Math.max(now, Math.min(...heardAt) + SILENT_AFTER_MS);
}
