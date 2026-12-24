// The shared safety suite: rules every game has to keep, checked by playing it through the real
// room. A game joins with one `GameSafety` entry; see "The safety suite" in CONTRIBUTING.md.
import { checkBadInput } from "./bad-input";
import type { AnyGameSafety } from "./contract";
import { checkDepartures, checkReturns } from "./drops";
import type { Rehearsal, Setting } from "./rehearsal";
import { checkRestore } from "./restore";
import { checkScores } from "./scores";
import { checkDealtSecrets, checkPlayedSecrets } from "./secrecy";
import { checkSize } from "./size";
import { checkTimers } from "./timers";

export type { ActionSecrecy, AnyGameSafety, DealtSecret, GameSafety, SafeView, SecretAction, WireAction } from "./contract";
export { rehearse } from "./rehearsal";
export type { Rehearsal, Setting } from "./rehearsal";
export { fullestStrokes, MAX_SAVED_ROOM_BYTES, MAX_VIEW_BYTES, measure } from "./size";
export type { Sizes } from "./size";

export interface SafetyRule {
  name: string;
  /** What went wrong, one line each, naming the moment and the field. Empty when the rule holds. */
  check: (rehearsal: Rehearsal) => string[];
  /** Whether to check it in a phone-only room too. Only what a screen carries differs in one. */
  phoneOnlyToo: boolean;
}

export const SAFETY_RULES: readonly SafetyRule[] = [
  { name: "what a player sends stays secret until its reveal", check: checkPlayedSecrets, phoneOnlyToo: true },
  { name: "what the game deals stays secret until its reveal", check: checkDealtSecrets, phoneOnlyToo: true },
  { name: "a returning player gets the seat, the screen and the deadline back", check: checkReturns, phoneOnlyToo: true },
  { name: "the game goes on without whoever leaves", check: checkDepartures, phoneOnlyToo: false },
  { name: "a restored room plays on as if never interrupted", check: checkRestore, phoneOnlyToo: true },
  { name: "every phase ends by itself", check: checkTimers, phoneOnlyToo: false },
  { name: "bad input changes nothing", check: checkBadInput, phoneOnlyToo: false },
  { name: "points land with their reveal and add up", check: checkScores, phoneOnlyToo: false },
  { name: "messages and the saved room stay under their limits", check: checkSize, phoneOnlyToo: true },
];

/** One table to run the suite at, and the rules that apply there. */
export interface SafetyRun {
  name: string;
  setting: Setting;
  rules: readonly SafetyRule[];
}

function runAt(safety: AnyGameSafety, players: number, sharedScreen: boolean): SafetyRun {
  return {
    name: `${players} players, ${sharedScreen ? "with a TV" : "phones only"}`,
    setting: { safety, players, sharedScreen },
    rules: SAFETY_RULES.filter((rule) => sharedScreen || rule.phoneOnlyToo),
  };
}

/** The smallest, a middle and the largest table, with a TV and, where the game allows it, without. */
export function safetyRuns(safety: AnyGameSafety): SafetyRun[] {
  const { minPlayers, maxPlayers, noTv } = safety.game;
  const sizes = new Set([minPlayers, Math.floor((minPlayers + maxPlayers) / 2), maxPlayers]);
  const modes = noTv === true ? [true, false] : [true];
  return [...sizes].flatMap((players) => modes.map((sharedScreen) => runAt(safety, players, sharedScreen)));
}
