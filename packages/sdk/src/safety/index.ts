// The shared safety suite: rules every game has to keep, checked by playing it through the real
// room. A game joins with one `GameSafety` entry; see "The safety suite" in CONTRIBUTING.md.
import { checkBadInput } from "./bad-input";
import type { AnyGameSafety } from "./contract";
import { checkDepartures, checkReturns, checkVotesForKicked } from "./drops";
import type { Rehearsal, Setting } from "./rehearsal";
import { checkRestore } from "./restore";
import { checkScores } from "./scores";
import { checkDealtSecrets, checkPlayedSecrets } from "./secrecy";
import { checkSize } from "./size";
import { checkTimers } from "./timers";
import { checkUnlisted } from "./unlisted";
import { checkUntouched } from "./untouched";
import { checkEmptied, checkLastKicked, checkSentKept } from "./waits";

export type { ActionSecrecy, AnyGameSafety, DealtSecret, GameSafety, SafeView, SecretAction, WireAction } from "./contract";
export { changedFields, keptRoomsSchema, openKept, roomsToKeep } from "./releases";
export type { KeptRoom } from "./releases";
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

/** An action nothing plays is one no other rule has looked at. */
function checkPlayed({ unplayed }: Rehearsal): string[] {
  return unplayed.map((type) => `"${type}" was never played: no bot got the room to take one, so have \`rarely\` send it`);
}

export const SAFETY_RULES: readonly SafetyRule[] = [
  { name: "every action gets played", check: checkPlayed, phoneOnlyToo: false },
  { name: "what a player sends stays secret until its reveal", check: checkPlayedSecrets, phoneOnlyToo: true },
  { name: "what the game deals stays secret until its reveal", check: checkDealtSecrets, phoneOnlyToo: true },
  { name: "every secret the game deals is listed", check: checkUnlisted, phoneOnlyToo: false },
  { name: "a returning player gets the seat, the screen and the deadline back", check: checkReturns, phoneOnlyToo: true },
  { name: "the game goes on without whoever leaves", check: checkDepartures, phoneOnlyToo: false },
  { name: "a phase keeps its time when every phone drops", check: checkEmptied, phoneOnlyToo: false },
  { name: "what a player sent counts though phones drop", check: checkSentKept, phoneOnlyToo: false },
  { name: "a kick that leaves nobody to act ends the phase", check: checkLastKicked, phoneOnlyToo: false },
  { name: "a vote for a kicked player is not kept", check: checkVotesForKicked, phoneOnlyToo: false },
  { name: "a restored room plays on as if never interrupted", check: checkRestore, phoneOnlyToo: true },
  { name: "the rules never edit a state in place", check: checkUntouched, phoneOnlyToo: false },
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

function runAt(setting: Setting): SafetyRun {
  const { players, sharedScreen } = setting;
  return {
    name: `${players} players, ${sharedScreen ? "with a TV" : "phones only"}`,
    setting,
    rules: SAFETY_RULES.filter((rule) => sharedScreen || rule.phoneOnlyToo),
  };
}

/**
 * The smallest, a middle and the largest table, with a TV and, where the game allows it, without.
 * `copies` is the same entry from fresh copies of its module (`Setting.copies`).
 */
export function safetyRuns(safety: AnyGameSafety, copies: readonly AnyGameSafety[]): SafetyRun[] {
  const { minPlayers, maxPlayers, noTv } = safety.game;
  const sizes = new Set([minPlayers, Math.floor((minPlayers + maxPlayers) / 2), maxPlayers]);
  const modes = noTv === true ? [true, false] : [true];
  return [...sizes].flatMap((players) => modes.map((sharedScreen) => runAt({ safety, copies, players, sharedScreen })));
}
