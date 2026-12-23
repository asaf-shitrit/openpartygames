// Pure helpers for the Imposter game: guess matching, vote tallying, scoring.
import type { PlayerId } from "@opg/protocol";
import { answersMatch, normalizeAnswer, roundMultiplier } from "@opg/sdk";
import type { ImposterState, ImposterWord } from "./state";
import {
  POINTS_CAUGHT_BEFORE_STEAL,
  POINTS_LAST_CHANCE_STEAL,
  POINTS_PER_CORRECT_VOTE,
  POINTS_PER_WORD,
  TWO_LAP_MAX_PLAYERS,
} from "./state";

export { normalizeAnswer } from "@opg/sdk";

/** The shortest word a plural ending may sit on: "gas" is not two of "ga". */
const MIN_PLURAL_STEM = 3;
/** Below this length one edit reaches another real word ("cat", "car"), so typos do not count. */
const MIN_TYPO_LENGTH = 5;

/** True when `plural` is `stem` with an English "s" or "es" on the end. */
function isPluralOf(plural: string, stem: string): boolean {
  if (stem.length < MIN_PLURAL_STEM) return false;
  return plural === `${stem}s` || plural === `${stem}es`;
}

/** Index of the first character where the two words part ways. */
function firstDifference(a: string, b: string): number {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at += 1;
  return at;
}

/** True when swapping the two neighbours at `at` in `a` gives `b`. */
function isSwapAt(a: string, b: string, at: number): boolean {
  const swapped = a.slice(0, at) + a.slice(at + 1, at + 2) + a.slice(at, at + 1) + a.slice(at + 2);
  return swapped === b;
}

/**
 * Damerau-Levenshtein distance of at most one: a wrong, missing, extra or swapped letter.
 * The single edit can only be at the first difference, so nothing else needs comparing.
 */
function isWithinOneEdit(a: string, b: string): boolean {
  const at = firstDifference(a, b);
  const restA = a.slice(at + 1);
  const restB = b.slice(at + 1);
  return (
    restA === restB || restA === b.slice(at) || a.slice(at) === restB || isSwapAt(a, b, at)
  );
}

function isTypoOf(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < MIN_TYPO_LENGTH) return false;
  return isWithinOneEdit(a, b);
}

/**
 * The last-chance comparison, kinder than `answersMatch` because the guess is typed on a phone
 * against a clock: it also takes an English singular or plural, and one typo in a longer word.
 */
export function isCloseGuess(guess: string, crewWord: string): boolean {
  if (answersMatch(guess, crewWord)) return true;
  const typed = normalizeAnswer(guess);
  const crew = normalizeAnswer(crewWord);
  return isPluralOf(typed, crew) || isPluralOf(crew, typed) || isTypoOf(typed, crew);
}

/**
 * Whether a last-chance guess steals the word. Some pairs are one letter apart ("hotel",
 * "hostel"), so the imposter's own decoy is never forgiven as a typo of the crew's word.
 */
export function isStealingGuess(guess: string, word: ImposterWord): boolean {
  if (answersMatch(guess, word.crew)) return true;
  if (answersMatch(guess, word.decoy)) return false;
  return isCloseGuess(guess, word.crew);
}

/** targetId -> voters. */
export function tallyVotes(votes: Record<PlayerId, PlayerId>) {
  const tally: Record<PlayerId, PlayerId[]> = {};
  for (const voter of Object.keys(votes)) {
    const target = votes[voter];
    if (target === undefined) continue;
    const voters = tally[target];
    if (voters === undefined) tally[target] = [voter];
    else voters.push(voter);
  }
  return tally;
}

/** Player ids with the highest non-zero vote count, in playerIds order. Empty when nobody got a vote. */
export function topVoted(
  tally: Record<PlayerId, PlayerId[]>,
  playerIds: readonly PlayerId[],
): PlayerId[] {
  let top = 0;
  let leaders: PlayerId[] = [];
  for (const id of playerIds) {
    const count = tally[id]?.length ?? 0;
    if (count === 0) continue;
    if (count > top) {
      top = count;
      leaders = [id];
    } else if (count === top) {
      leaders.push(id);
    }
  }
  return leaders;
}

/** Caught = exactly one unique top vote-getter, and that player is the imposter. */
export function isCaught(
  tally: Record<PlayerId, PlayerId[]>,
  imposterId: PlayerId,
  playerIds: readonly PlayerId[],
): boolean {
  const leaders = topVoted(tally, playerIds);
  return leaders.length === 1 && leaders[0] === imposterId;
}

/** What the votes decided, once the reveal starts. A tie is never "caught". */
export type RevealOutcome =
  | { kind: "caught" }
  | { kind: "wrong"; accusedId: PlayerId }
  | { kind: "tie"; tiedIds: PlayerId[] }
  | { kind: "no-votes" };

/** Reads the tally into one of the four reveal outcomes. */
export function revealOutcome(
  tally: Record<PlayerId, PlayerId[]>,
  imposterId: PlayerId | null,
  playerIds: readonly PlayerId[],
): RevealOutcome {
  const leaders = topVoted(tally, playerIds);
  const only = leaders[0];
  if (only === undefined) return { kind: "no-votes" };
  if (leaders.length > 1) return { kind: "tie", tiedIds: leaders };
  if (only === imposterId) return { kind: "caught" };
  return { kind: "wrong", accusedId: only };
}

/** What the word being played multiplies its awards by: 2 on the last one. */
export function currentMultiplier(state: ImposterState): number {
  return roundMultiplier({ number: state.wordIndex + 1, count: state.words.length });
}

/** How the current word ended, as far as scoring cares. */
export interface WordOutcome {
  caught: boolean | null;
  guessCorrect: boolean | null;
  /** Multiplies every award. Default 1. */
  multiplier?: number;
}

/** One entry per player currently on the roster, all on zero. */
function zeroPoints(playerIds: readonly PlayerId[]) {
  const points: Record<PlayerId, number> = {};
  for (const id of playerIds) points[id] = 0;
  return points;
}

/**
 * Awards, but only to someone still in the room.
 *
 * `points` starts as one entry per current player, so an id missing from it is one the room
 * has already removed — and writing to it would put that player back into `scores`. That is
 * reachable for the imposter as well as for a voter: a word can now be resolved after the
 * imposter has been kicked, rather than cancelled.
 */
function award(
  points: Record<PlayerId, number>,
  id: PlayerId,
  amount: number,
): void {
  if (points[id] === undefined) return;
  points[id] = amount;
}

/**
 * Points for the current word. Not caught: the imposter takes POINTS_PER_WORD. Caught: everyone
 * who voted for them scores, less when the imposter steals the word back on the last chance.
 */
export function scoreWord(
  word: ImposterWord,
  outcome: WordOutcome,
  tally: Record<PlayerId, PlayerId[]>,
  playerIds: readonly PlayerId[],
) {
  const points = zeroPoints(playerIds);
  const multiplier = outcome.multiplier ?? 1;
  if (outcome.caught !== true) {
    award(points, word.imposterId, POINTS_PER_WORD * multiplier);
    return points;
  }
  const stolen = outcome.guessCorrect === true;
  if (stolen) award(points, word.imposterId, POINTS_LAST_CHANCE_STEAL * multiplier);
  const votePoints = stolen ? POINTS_CAUGHT_BEFORE_STEAL : POINTS_PER_CORRECT_VOTE;
  for (const voter of tally[word.imposterId] ?? []) {
    award(points, voter, votePoints * multiplier);
  }
  return points;
}

/**
 * Rotates the speaking order by wordIndex. The imposter gets no special seat: if they were
 * kept out of first place, the first speaker would be proven innocent every word.
 */
export function buildClueOrder(
  playerIds: readonly PlayerId[],
  wordIndex: number,
): PlayerId[] {
  if (playerIds.length === 0) return [];
  const start = wordIndex % playerIds.length;
  return [...playerIds.slice(start), ...playerIds.slice(0, start)];
}

/** How many laps of clues a table this size gets for each word. */
export function lapsFor(playerCount: number): number {
  return playerCount <= TWO_LAP_MAX_PLAYERS ? 2 : 1;
}

/**
 * The order for the next lap: the same circle, started one seat later, so whoever opened the
 * last lap with nothing to go on now closes this one. A straight reverse would hand the last
 * speaker two clues in a row. The rotation can do that too when players between them are away
 * or were kicked; the unrotated order then keeps the turns apart.
 */
export function nextLapOrder(
  order: readonly PlayerId[],
  spokenIds: readonly PlayerId[],
  connectedIds: readonly PlayerId[],
): PlayerId[] {
  const rotated = buildClueOrder(order, 1);
  const opener = rotated.find((id) => connectedIds.includes(id));
  return opener === spokenIds[spokenIds.length - 1] ? [...order] : rotated;
}
