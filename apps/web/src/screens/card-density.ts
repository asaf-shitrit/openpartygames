/**
 * How roomy a game's card is on the TV screens that list every game, from the number of games.
 * The stage is a fixed 1920x1080 that never scrolls, so more games means smaller cards:
 *
 * - `wide`: one or two games, with room to spare.
 * - `dense`: three to five, two to a row.
 * - `snug`: six, three full rows. Every description still fits, with tighter spacing.
 * - `compact`: seven to ten. Five rows of descriptions do not fit at a size a sofa can read, so
 *   the cards carry the name and the player range only.
 *
 * Eleven games need a sixth row, which does not fit: `pnpm e2e:layout` fails on the real lists.
 */
export type CardDensity = "wide" | "dense" | "snug" | "compact";

export function cardDensity(gameCount: number): CardDensity {
  if (gameCount <= 2) return "wide";
  if (gameCount <= 5) return "dense";
  return gameCount === 6 ? "snug" : "compact";
}
