// Everything a phone can send at the wrong time or in the wrong shape. Stale tabs, double taps and
// hand-written frames are all just messages to a room, and none of them may move it.
import type { PlayerId } from "@opg/protocol";
import { createRng } from "../rng";
import type { Caller } from "../types";
import type { WireAction } from "./contract";
import { openTable, playOut, spread, takenIn, type Moment, type Rehearsal, type Setting, type TakenBeat } from "./rehearsal";
import { Table, type Json, type SavedTable } from "./table";

/** Real actions of each type that are sent again where they do not belong. */
const SAMPLES_PER_TYPE = 3;
/** Ids no room deals, two of which every JavaScript object already answers to. */
const NO_SUCH_IDS = ["nobody-here", "constructor", "__proto__"];
/** The one field whose words players make up; any other string a bot sends is an id off its screen. */
const FREE_TEXT = "text";
/** Dice to ask a player's rare moves with: one roll may well come up with nothing. */
const RARE_TRIES = [1, 2, 3, 4, 5];

function nested(depth: number): Json {
  let value: Json = [];
  for (let level = 0; level < depth; level += 1) value = [value];
  return value;
}

const SHALLOW_JUNK: readonly Json[] = [
  null,
  7,
  "vote",
  [],
  {},
  { type: null },
  { type: "no-such-action" },
  { type: "constructor" },
  { type: ["vote"] },
];
const WRONG_VALUES: readonly Json[] = [null, true, -1, 1.5, "", "x".repeat(3000), [], {}, [null], nested(40)];

/** Every way to drop one field of an action, or to put the wrong thing in it. */
function brokenVersions(action: WireAction): Json[] {
  return Object.keys(action).flatMap((key) => {
    const others = Object.entries(action).filter(([field]) => field !== key);
    const versions: Json[] = WRONG_VALUES.map((value) => Object.fromEntries(others.concat([[key, value]])));
    return versions.concat(Object.fromEntries(others));
  });
}

/** One message to try on a room, and how to name it in a failure. */
interface Attempt {
  caller: Caller;
  action: Json;
  name: string;
}

/** What sending this did wrong, or null when the room takes no notice. */
function send(table: Table, { caller, action }: Attempt): string | null {
  try {
    return table.frame(caller, { t: "game-action", action })?.changed === true ? "changed the room" : null;
  } catch (error) {
    return `threw ${String(error)}`;
  }
}

/** Whether a message leaves a mark on the saved room, though the room said nothing had changed. */
function leavesAMark(at: SavedTable, attempt: Attempt): boolean {
  const table = Table.load(at);
  const before = table.save().data;
  send(table, attempt);
  return table.save().data !== before;
}

/** Sends every message to one room, which has to be the same room afterwards. */
function refusals(at: SavedTable, attempts: readonly Attempt[]): string[] {
  const table = Table.load(at);
  const before = table.save().data;
  const problems = attempts.flatMap((attempt) => {
    const problem = send(table, attempt);
    return problem === null ? [] : [`${attempt.name} ${problem}`];
  });
  if (problems.length > 0 || table.save().data === before) return problems;
  return attempts.filter((attempt) => leavesAMark(at, attempt)).map(({ name }) => `${name} changed the saved room without a word`);
}

function asPlayer(playerId: PlayerId): Caller {
  return { kind: "player", playerId };
}

interface Sample {
  action: WireAction;
  beat: TakenBeat;
  /** Every phase in which the game took an action of this type. */
  phases: Set<string>;
}

function samplesOf(games: Rehearsal["games"]): Sample[] {
  const moves = takenIn(games);
  return [...new Set(moves.map((beat) => beat.move.action.type))].flatMap((type) => {
    const sent = moves.filter((beat) => beat.move.action.type === type);
    const phases = new Set(sent.map((beat) => beat.phase));
    return spread(sent, SAMPLES_PER_TYPE).map((beat) => ({ action: beat.move.action, beat, phases }));
  });
}

/** Real actions in a phase that does not take them, from everyone in the game. */
function wrongPhase(moment: Moment, samples: readonly Sample[]): Attempt[] {
  const misplaced = samples.filter((sample) => !sample.phases.has(moment.phase));
  return moment.at.roster.flatMap((playerId) =>
    misplaced.map(({ action }) => ({ caller: asPlayer(playerId), action, name: `"${action.type}" sent in "${moment.phase}"` })),
  );
}

/** Real actions, in their own phase too, from the TV, a stranger and someone waiting for the next game. */
function outsiders(moment: Moment, samples: readonly Sample[]): Attempt[] {
  const { lateId } = moment.at;
  const callers: Caller[] = [{ kind: "host" }, { kind: "anonymous" }];
  if (lateId !== null) callers.push(asPlayer(lateId));
  return callers.flatMap((caller) =>
    samples.map(({ action }) => ({ caller, action, name: `"${action.type}" from outside the game (${caller.kind})` })),
  );
}

/** Payloads that are not actions at all, from someone whose turn it is to send one. */
function malformed(moment: Moment, broken: readonly Json[]): Attempt[] {
  const sender = Table.load(moment.at).nextMove()?.playerId ?? moment.at.roster[0] ?? "";
  return broken.map((action) => ({
    caller: asPlayer(sender),
    action,
    name: `a malformed action in "${moment.phase}" (${JSON.stringify(action).slice(0, 80)})`,
  }));
}

/** Broken payloads the game's own schema has to refuse. One nested too deep to walk is always kept. */
function brokenActions({ setting }: Rehearsal, samples: readonly Sample[]): Json[] {
  const { actionSchema } = setting.safety.game;
  const oneEach = samples.filter((sample, at) => samples.findIndex((other) => other.action.type === sample.action.type) === at);
  const wrong = [...SHALLOW_JUNK, ...oneEach.flatMap(({ action }) => brokenVersions(action))];
  return [...wrong.filter((json) => !actionSchema.safeParse(json).success), nested(1500)];
}

/** The fields of an action that hold the id of something on this player's screen. */
function idsIn(action: WireAction, at: SavedTable, playerId: PlayerId): string[] {
  const screen = JSON.stringify(Table.load(at).view(playerId));
  return Object.keys(action).filter((key) => {
    const written = JSON.stringify(action[key] ?? null);
    return key !== "type" && key !== FREE_TEXT && written.startsWith('"') && screen.includes(written);
  });
}

/** Whether this move could be this player's own: they have one like it to make, on something they can see. */
function couldMake(at: SavedTable, playerId: PlayerId, { action, playerId: senderId }: TakenBeat["move"]): boolean {
  const seen = idsIn(action, at, playerId);
  if (idsIn(action, at, senderId).some((key) => !seen.includes(key))) return false;
  const table = Table.load(at);
  return RARE_TRIES.some((seed) => [table.offer(playerId), table.rare(playerId, createRng(seed))].some((offer) => offer?.type === action.type));
}

/** A real move, from everyone in the game whose move it is not. */
function notTheirs({ before, move }: TakenBeat): string[] {
  const others = before.roster.filter((id) => id !== move.playerId && !couldMake(before, id, move));
  const name = `"${move.action.type}" from a player whose move it is not`;
  return refusals(before, others.map((playerId) => ({ caller: asPlayer(playerId), action: move.action, name })));
}

/** A real move, but naming an option, a drawing or a player that does not exist. */
function unknownIds({ before, move }: TakenBeat): string[] {
  const { playerId, action } = move;
  const attempts = idsIn(action, before, playerId).flatMap((key) =>
    NO_SUCH_IDS.map((id) => {
      const name = `"${action.type}" with "${id}" as its ${key}`;
      return { caller: asPlayer(playerId), action: { ...action, [key]: id }, name };
    }),
  );
  return refusals(before, attempts);
}

/** Plays a game with every action sent twice, and once more after the game is over. */
function doubled(setting: Setting, seed: number): string[] {
  const table = openTable(setting, seed);
  const problems: string[] = [];
  const sent: Attempt[] = [];
  const repeat = (attempt: Attempt): void => {
    const problem = send(table, attempt);
    if (problem !== null) problems.push(`${attempt.name} ${problem}`);
  };
  playOut(table, (move) => {
    if (move === "wait") return;
    const { playerId, action } = move;
    const attempt = { caller: asPlayer(playerId), action, name: `"${action.type}" sent twice` };
    sent.push(attempt);
    // A presenter's next "next" is a move of its own: only what their bot would not send again is a repeat.
    if (table.offer(playerId, createRng(1))?.type !== action.type) repeat(attempt);
  });
  for (const attempt of sent.slice(-1)) repeat({ ...attempt, name: "an action sent after the game" });
  return problems;
}

/** Malformed, late, repeated and misplaced actions change nothing and never throw. */
export function checkBadInput(rehearsal: Rehearsal): string[] {
  const { setting, games, moments } = rehearsal;
  const samples = samplesOf(games);
  const broken = brokenActions(rehearsal, samples);
  const refused = moments.flatMap((moment) =>
    refusals(moment.at, [...wrongPhase(moment, samples), ...outsiders(moment, samples), ...malformed(moment, broken)]),
  );
  const misdirected = samples.flatMap(({ beat }) => unknownIds(beat).concat(notTheirs(beat)));
  return [...new Set([...refused, ...misdirected, ...games.flatMap(({ seed }) => doubled(setting, seed))])];
}
