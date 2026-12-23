// Puts the reactions that just arrived on the stage inside it, wearing their sender's avatar.
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { PlayerSummary } from "@opg/protocol";
import { ReactionStampsProvider } from "@opg/ui";
import type { LiveReaction } from "../useLiveReactions";

export interface StageReactionsProps {
  reactions: readonly LiveReaction[];
  players: readonly PlayerSummary[];
  children: ReactNode;
}

export function StageReactions({ reactions, players, children }: StageReactionsProps) {
  const stamps = useMemo(
    () =>
      reactions.map(({ key, slot, reaction, playerId }) => ({
        key,
        slot,
        reaction,
        avatar: players.find((player) => player.id === playerId)?.avatar ?? null,
      })),
    [reactions, players],
  );
  return <ReactionStampsProvider value={stamps}>{children}</ReactionStampsProvider>;
}
