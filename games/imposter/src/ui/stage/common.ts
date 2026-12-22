// Shared helpers for the Imposter no-TV stage sections.
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";

export function findPlayer(
  players: PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (!id) return null;
  return players.find((player) => player.id === id) ?? null;
}

export function nameOf(
  players: PlayerSummary[],
  id: PlayerId | null,
  someone: string,
): string {
  return findPlayer(players, id)?.name ?? someone;
}

export function avatarOf(players: PlayerSummary[], id: PlayerId | null) {
  return findPlayer(players, id)?.avatar ?? null;
}

/**
 * Takes what is left of a wrapping row, and gives up the line only when its longest word no
 * longer fits beside its neighbour, which is what 200% text does to it.
 */
export const ROOM_FOR_WORDS: CSSProperties = {
  flex: "1 1 min-content",
  minWidth: 0,
  overflowWrap: "break-word",
};
