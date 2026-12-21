// Which content a game may deal from, given what the room already played. Games shuffle whatever
// they are handed, so the no-repeat rule holds only if a played item is never handed over
// while enough unplayed ones remain.
import { contentItemId, filterContent } from "./content";
import type { ContentItem, GameContent, Rng } from "./types";

export interface DealPool {
  /** What `setup` may shuffle and deal from. */
  content: GameContent;
  /** True when the unplayed items ran short and already played ones were let back in. */
  recycled: boolean;
}

/**
 * Every unplayed item, plus just enough already played ones (picked with `rng`) to reach
 * `needed`. The rng is only drawn from when such a top-up happens.
 */
export function dealPool(
  content: GameContent,
  usedIds: readonly string[],
  needed: number,
  rng: Rng,
): DealPool {
  const used = new Set(usedIds);
  const items: readonly ContentItem[] = content.items;
  const played = items.filter((item) => used.has(contentItemId(item)));
  const missing = needed - (items.length - played.length);
  const topUp = new Set(missing > 0 ? rng.shuffle(played).slice(0, missing) : []);
  return {
    content: filterContent(
      content,
      (item) => topUp.has(item) || !used.has(contentItemId(item)),
    ),
    recycled: topUp.size > 0,
  };
}

/**
 * The played ids after a deal. A recycled deal starts the list over from what it just dealt;
 * otherwise the list only gains ids it did not hold, so it never outgrows the catalog.
 */
export function usedAfterDeal(
  usedIds: readonly string[],
  dealtIds: readonly string[],
  recycled: boolean,
): string[] {
  return [...new Set(recycled ? dealtIds : [...usedIds, ...dealtIds])];
}
