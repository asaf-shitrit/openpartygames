// The reactions on this screen's stage right now. They arrive on their own server message, stay
// a couple of seconds and are gone; nothing about them is in a room view.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlayerId, ReactionId } from "@opg/protocol";
import { REACTION_SLOTS } from "@opg/ui";

/** How long a reaction stays on the stage. */
export const REACTION_SHOWN_MS = 2400;

export interface LiveReaction {
  key: number;
  /** Its place on the stage; see `ReactionStamp`. */
  slot: number;
  playerId: PlayerId;
  reaction: ReactionId;
}

/** The first free slot, or the oldest reaction's when the stage is full. */
function slotFor(live: readonly LiveReaction[]): number {
  const taken = new Set(live.map((each) => each.slot));
  for (let slot = 0; slot < REACTION_SLOTS; slot += 1) {
    if (!taken.has(slot)) return slot;
  }
  return live[0]?.slot ?? 0;
}

/** Adds a reaction, oldest first; on a full stage it replaces the oldest. */
export function placeReaction(
  live: readonly LiveReaction[],
  incoming: Omit<LiveReaction, "slot">,
): LiveReaction[] {
  const slot = slotFor(live);
  return [...live.filter((each) => each.slot !== slot), { ...incoming, slot }];
}

export interface LiveReactions {
  reactions: readonly LiveReaction[];
  add: (playerId: PlayerId, reaction: ReactionId) => void;
}

export function useLiveReactions(): LiveReactions {
  const [reactions, setReactions] = useState<readonly LiveReaction[]>([]);
  const nextKey = useRef(0);
  const timers = useRef(new Set<number>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const id of pending) window.clearTimeout(id);
      pending.clear();
    };
  }, []);

  const add = useCallback((playerId: PlayerId, reaction: ReactionId) => {
    const key = nextKey.current;
    nextKey.current += 1;
    setReactions((live) => placeReaction(live, { key, playerId, reaction }));
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      setReactions((live) => live.filter((each) => each.key !== key));
    }, REACTION_SHOWN_MS);
    timers.current.add(id);
  }, []);

  return { reactions, add };
}
