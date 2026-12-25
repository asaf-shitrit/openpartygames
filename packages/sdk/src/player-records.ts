// Small copies of the per-player records a game keeps: scores, points, votes, answers.
import type { PlayerId } from "@opg/protocol";

/**
 * Adds `gained` into `scores`. An id `scores` does not hold is ignored, so points can never bring
 * a player who left back onto the scoreboard.
 */
export function addPoints(scores: Record<PlayerId, number>, gained: Record<PlayerId, number>) {
  const next = { ...scores };
  for (const id of Object.keys(gained)) {
    if (next[id] === undefined) continue;
    next[id] = (next[id] ?? 0) + (gained[id] ?? 0);
  }
  return next;
}

/** A copy of `record` without one key: a player who left, or an answer they may give again. */
export function withoutKey<T>(record: Record<string, T>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}
