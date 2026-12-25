// End-of-game awards: the step every game's awards share. What to count is each game's own.
import type { Award, PlayerId } from "@opg/protocol";

/**
 * The award for the highest count, shared by everyone who holds it, or null when nobody reaches
 * `threshold`.
 */
export function topAward(id: string, counts: Record<PlayerId, number>, threshold: number): Award | null {
  let top = 0;
  let leaders: PlayerId[] = [];
  for (const [playerId, value] of Object.entries(counts)) {
    if (value < threshold) continue;
    if (value > top) {
      top = value;
      leaders = [playerId];
    } else if (value === top) {
      leaders.push(playerId);
    }
  }
  return leaders.length > 0 ? { id, playerIds: leaders, value: top } : null;
}
