// What the favourite screens say about a chain's votes, worked out once for the TV and the phone.
import { format, pickPluralByCount } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchLinkView } from "../state";

export function votesLabel(t: Dictionary, votes: number): string {
  return format(pickPluralByCount(votes, t.sketchPhone.votes), { count: votes });
}

export interface Tally {
  link: SketchLinkView;
  votes: number;
}

/**
 * Everybody else's links that got a vote, most votes first and in chain order on a tie. A link
 * nobody voted for is left out rather than shown up with a zero.
 */
export function runnersUp(
  links: readonly SketchLinkView[],
  counts: Record<string, number>,
  favouriteId: string | null,
): Tally[] {
  const tallies = links
    .map((link) => ({ link, votes: counts[link.id] ?? 0 }))
    .filter((tally) => tally.link.id !== favouriteId);
  const ordered: Tally[] = [];
  // Counted down from the top score rather than sorted: ES2022 has no Array#toSorted.
  for (let votes = Math.max(0, ...tallies.map((tally) => tally.votes)); votes > 0; votes -= 1) {
    ordered.push(...tallies.filter((tally) => tally.votes === votes));
  }
  return ordered;
}
