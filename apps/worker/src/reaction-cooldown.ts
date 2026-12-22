// One reaction per player per REACTION_COOLDOWN_MS, whichever of their sockets it came from.
//
// The record lives in memory only. A room that hibernates forgets it, which costs nothing: it
// takes about ten quiet seconds to hibernate, and by then every cooldown has run out.
import { REACTION_COOLDOWN_MS, type PlayerId } from "@opg/protocol";

/** When each player last reacted. Holds only players still cooling down. */
export type ReactionTimes = Map<PlayerId, number>;

/** Spends the player's reaction when they have one, and says whether they did. */
export function takeReaction(times: ReactionTimes, playerId: PlayerId, now: number): boolean {
  for (const [id, at] of times) {
    if (now - at >= REACTION_COOLDOWN_MS) times.delete(id);
  }
  if (times.has(playerId)) return false;
  times.set(playerId, now);
  return true;
}
