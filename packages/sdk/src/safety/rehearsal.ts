// Whole games played ahead of time by bots, kept move by move, so a rule can return to any moment
// of any phase. Rules share one rehearsal per table, which is what keeps the suite quick.
import type { PlayerId, RoomOptions } from "@opg/protocol";
import type { GameContent } from "../types";
import type { AnyGameSafety } from "./contract";
import { sampleContent } from "./content";
import { Table, type Played, type SavedTable } from "./table";

/** Enough of each kind for two full games of anything we play, so no deal runs short. */
const ITEMS = 60;
/** Far past any real game: Sketch Phone at eight players takes about 300 moves. */
export const MAX_MOVES = 3000;
/** How many different games the bots may try before a phase or an action counts as out of reach. */
const MAX_GAMES = 40;

/** When one player's phone drops in a story that needs one, and for how many moves. */
const DROP_EVERY = 12;
const GONE_FOR = 3;

/** The table a rehearsal is played at. */
export interface Setting {
  safety: AnyGameSafety;
  /**
   * The same entry from fresh copies of its module, two or more, as a restarted Worker loads it.
   * What a game keeps in a module variable is lost between them.
   */
  copies: readonly AnyGameSafety[];
  players: number;
  sharedScreen: boolean;
  /** How many items to deal from, when fewer than usual will do. */
  items?: number;
  /** The length and pace the VIP chose, when not the usual. */
  options?: Partial<RoomOptions>;
}

/** One move of a rehearsed game, and the room just before it. */
export interface Beat {
  phase: string;
  /** Counts the phases a game has been through, so two visits to one phase differ. */
  visit: number;
  before: SavedTable;
  move: Played | "wait";
}

/** A beat in which a player's action changed the room. */
export type TakenBeat = Beat & { move: Played };

/** One game the bots played, from the first move to the last. */
export interface RehearsedGame {
  /** Deals the same game again, in a room of its own. */
  seed: number;
  beats: Beat[];
}

/** A moment worth trying things at: the start or the middle of a phase. */
export interface Moment {
  phase: string;
  /** Says which moment this is, as it should read in a failure. */
  label: string;
  /** Names the visit to the phase; its start and its middle share one. */
  visit: string;
  at: SavedTable;
}

export interface Rehearsal {
  setting: Setting;
  /** One entry per game played. The first always runs from start to finish. */
  games: RehearsedGame[];
  moments: Moment[];
  /** Phases no game reached. */
  missing: string[];
  /** Actions no player got the room to take in any game. */
  unplayed: string[];
}

/** Every action the room took, in order. */
export function takenIn(games: readonly RehearsedGame[]): TakenBeat[] {
  return games.flatMap((game) => game.beats).filter((beat): beat is TakenBeat => beat.move !== "wait" && beat.move.taken);
}

/** What every room of the suite is dealt from. */
export function contentFor({ safety, items = ITEMS }: Setting): GameContent {
  return sampleContent(safety.game.contentKind, items);
}

export function openTable(setting: Setting, seed: number, options = setting.options): Table {
  const { safety, players, sharedScreen } = setting;
  const content = contentFor(setting);
  return Table.open({ safety, players, sharedScreen, seed, content, options });
}

/** Plays a game to its end, keeping every beat. Stops short when the room gets stuck. */
function playGame(setting: Setting, seed: number): Beat[] {
  const table = openTable(setting, seed);
  const beats: Beat[] = [];
  let visit = 0;
  for (let phase = table.phase(); phase !== null && beats.length < MAX_MOVES; phase = table.phase()) {
    const last = beats.at(-1);
    if (last !== undefined && last.phase !== phase) visit += 1;
    const before = table.save();
    const move = table.step();
    if (move === null) break;
    beats.push({ phase, visit, before, move });
  }
  return beats;
}

/** The start and the middle of one visit to a phase. */
function momentsOf(visit: readonly Beat[], when: string): Moment[] {
  const middle = visit[Math.floor(visit.length / 2)];
  return [visit[0], middle].flatMap((beat, index) => {
    if (beat === undefined || (index === 1 && beat === visit[0])) return [];
    const label = `${when} "${beat.phase}", ${index === 0 ? "at its start" : "halfway"}`;
    return [{ phase: beat.phase, label, visit: `${when} ${beat.phase}`, at: beat.before }];
  });
}

function visitsTo(phase: string, game: readonly Beat[]): Beat[][] {
  const beats = game.filter((beat) => beat.phase === phase);
  return [...new Set(beats.map((beat) => beat.visit))].map((visit) => beats.filter((beat) => beat.visit === visit));
}

/** The first and the last visit a game pays to a phase; the last is where rounds pay double. */
function momentsIn(phase: string, game: readonly Beat[]): Moment[] {
  const visits = visitsTo(phase, game);
  const first = visits[0] ?? [];
  const last = visits.length > 1 ? (visits.at(-1) ?? []) : [];
  return [...momentsOf(first, "first"), ...momentsOf(last, "last")];
}

/** The start and the middle of every visit to every phase, in every game played. */
export function everyVisit({ games }: Rehearsal): Moment[] {
  return games.flatMap(({ seed, beats }) =>
    [...new Set(beats.map(({ visit }) => visit))].flatMap((visit) =>
      momentsOf(beats.filter((beat) => beat.visit === visit), `game ${seed}, phase ${visit + 1}:`),
    ),
  );
}

/** Plays games until the bots have been through every phase and action, or have clearly failed to. */
export function rehearse(setting: Setting): Rehearsal {
  const games: RehearsedGame[] = [];
  const moments: Moment[] = [];
  let missing: string[] = [...setting.safety.phases];
  let unplayed = Object.keys(setting.safety.actions);
  for (let seed = 1; seed <= MAX_GAMES && (missing.length + unplayed.length > 0 || seed === 1); seed += 1) {
    const game = playGame(setting, seed);
    const found = missing.filter((phase) => game.some((beat) => beat.phase === phase));
    const taken = new Set(takenIn([{ seed, beats: game }]).map(({ move }) => move.action.type));
    const isNew = found.length > 0 || unplayed.some((type) => taken.has(type));
    if (!isNew && seed > 1) continue;
    games.push({ seed, beats: game });
    unplayed = unplayed.filter((type) => !taken.has(type));
    moments.push(...found.flatMap((phase) => momentsIn(phase, game)));
    missing = missing.filter((phase) => !found.includes(phase));
  }
  return { setting, games, moments, missing, unplayed };
}

/** Up to `count` items spread evenly over a list, its first and last among them. */
export function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const step = (items.length - 1) / (count - 1);
  return Array.from({ length: count }, (_, index) => items[Math.round(index * step)]).filter((item) => item !== undefined);
}

/** Plays on until the game ends. False when it never does. */
export function playOut(table: Table, afterEach: (move: Played | "wait") => void = () => {}, ids?: () => readonly PlayerId[]): boolean {
  for (let moves = 0; moves < MAX_MOVES && table.playing; moves += 1) {
    const move = table.step(ids?.());
    if (move === null) return false;
    afterEach(move);
  }
  return !table.playing;
}

/** Drops and returns the second player, by the number of moves played: the same for any two tables. */
export function comeAndGo(table: Table, moves: number): void {
  const playerId = table.roster[1] ?? "";
  if (moves % DROP_EVERY === DROP_EVERY - GONE_FOR) table.drop(playerId);
  if (moves > 0 && moves % DROP_EVERY === 0) table.rejoin(playerId);
}
