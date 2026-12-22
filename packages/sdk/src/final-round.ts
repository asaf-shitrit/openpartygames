/** What the closing round (or rounds) of a scored game multiplies every award by. */
export const FINAL_ROUND_MULTIPLIER = 2;

/** Where the game is: round `number` (from 1) of the `count` this game really plays. */
export interface RoundPosition {
  number: number;
  count: number;
}

/** 2 while the round is one of the game's last `finalRounds`, 1 before that. */
export function roundMultiplier({ number, count }: RoundPosition, finalRounds = 1): number {
  return number > count - finalRounds ? FINAL_ROUND_MULTIPLIER : 1;
}

/**
 * How many doubled rounds are left, this one included, or null when this round pays its normal
 * points. Takes the multiplier the room sent rather than working it out again, so the badge on
 * screen can never disagree with the points the round pays.
 */
export function doubledRoundsLeft(
  multiplier: number | undefined,
  { number, count }: RoundPosition,
): number | null {
  if (multiplier === undefined || multiplier <= 1) return null;
  return Math.max(1, count - number + 1);
}
