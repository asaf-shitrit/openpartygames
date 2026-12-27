// A deploy hands every room to the next release, which finds it as the last one saved it. The rest
// of the suite saves and restores with the same code, so it cannot see a release that no longer
// understands what an older one wrote. This saves a room at every moment that matters, to be kept as
// a file, and later opens it with the code of the day and plays it on. The files, and when an old
// one may go, are the business of scripts/saved-rooms.mjs.
import type { ActiveGameView, RoomView } from "@opg/protocol";
import { z } from "zod";
import type { AnyGameSafety } from "./contract";
import { found, nameOf } from "./diff";
import { contentFor, MAX_MOVES, openTable, playOut, type Setting } from "./rehearsal";
import { ScoreKeeper } from "./scores";
import { Table, type Json, type SavedTable } from "./table";

/** Enough for a full game at the smallest table, and few enough to keep the files small. */
const ITEMS = 12;
/** How many games to look for rooms in. Each takes a few milliseconds. */
const GAMES = 6;

/** What the room must still know after a deploy, each named as it should read in a failure. */
const memorySchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
type Memory = z.infer<typeof memorySchema>;

const keptRoomSchema = z.object({
  /** The moment it was saved at. */
  label: z.string(),
  version: z.literal(1),
  /** The room as the release saved it, to the letter. */
  data: z.string(),
  clock: z.number(),
  bots: z.number(),
  roster: z.array(z.string()),
  lateId: z.string().nullable(),
  tokens: z.record(z.string(), z.string()),
  memory: memorySchema,
});

/** One room as a release saved it, with what its players and their phones know about it. */
export type KeptRoom = z.infer<typeof keptRoomSchema>;

export const keptRoomsSchema = z.array(keptRoomSchema).min(1);

// ---------- Saving ----------

/** The choices, the scores and the crowns the TV shows. */
function memoryOf(table: Table): Memory {
  const { players, vipId, options, selectedGameId, sharedScreen, lastResult } = table.tv();
  const scores = table.stage()?.totals ?? lastResult?.scores ?? {};
  const seats = players.flatMap(({ id, name, avatar, crowns }) => [
    [`${name}'s avatar`, avatar],
    [`${name}'s crowns`, crowns],
    [`${name}'s score`, scores[id] ?? null],
  ]);
  return Object.fromEntries([
    ["the VIP", vipId],
    ["the picked game", selectedGameId],
    ["the shared screen", sharedScreen],
    ["the length", options.length],
    ["the pace", options.pace],
    ...seats,
  ]);
}

function keep(table: Table, label: string): KeptRoom {
  const { version, data, clock, bots, roster, lateId, tokens } = table.save();
  return { label, version, data, clock, bots, roster, lateId, tokens: Object.fromEntries(tokens), memory: memoryOf(table) };
}

/** A moment of a phase, and the fields the game's state has there. */
interface Sighting {
  phase: string;
  fields: string[];
  visit: string;
  at: SavedTable;
}

/** Plays one game, and hands over the room before every move. */
function* sightingsIn(setting: Setting, seed: number): Generator<Sighting> {
  const table = openTable(setting, seed);
  let visits = 0;
  for (let moves = 0; moves < MAX_MOVES && table.playing; moves += 1) {
    const state = table.state();
    yield { phase: state.phase, fields: Object.keys(state), visit: `${seed}/${visits}`, at: table.save() };
    if (table.step() === null) return;
    if (table.phase() !== state.phase) visits += 1;
  }
}

/** Whether two rooms are in one phase with the same fields, whatever order those are in. */
function isLike(a: Sighting, b: Sighting): boolean {
  return a.phase === b.phase && a.fields.length === b.fields.length && a.fields.every((field) => b.fields.includes(field));
}

/**
 * One room for each phase and each set of fields the state can have in it. A field that is only
 * there at times is what a later release trips over when it starts to count on it, so a room
 * without it has to be among them. Each is taken as late in the phase as it goes, when most players
 * have acted: on the first visit like it, or on the last.
 */
function sightingsOf(setting: Setting, which: "first" | "last"): Sighting[] {
  const kept: Sighting[] = [];
  for (let seed = 1; seed <= GAMES; seed += 1) {
    for (const sighting of sightingsIn(setting, seed)) {
      const at = kept.findIndex((earlier) => isLike(earlier, sighting));
      if (at === -1) kept.push(sighting);
      else if (which === "last" || kept[at]?.visit === sighting.visit) kept[at] = sighting;
    }
  }
  return kept;
}

/** The phase, and which of the fields the game's state can have it lacks. */
function nameOfSighting({ phase, fields }: Sighting, all: ReadonlySet<string>): string {
  const lacking = Array.from(all).filter((field) => !fields.includes(field));
  return lacking.length === 0 ? `"${phase}"` : `"${phase}" without ${lacking.join(", ")}`;
}

function phasesOf(setting: Setting, which: "first" | "last", change: (table: Table) => void, note: string): KeptRoom[] {
  const sightings = sightingsOf(setting, which);
  const all = new Set(sightings.flatMap(({ fields }) => fields));
  return sightings.map((sighting) => {
    const table = Table.load(sighting.at);
    change(table);
    return keep(table, `${nameOfSighting(sighting, all)}, ${note}`);
  });
}

function lobbyOf(setting: Setting): Table {
  return Table.lobby({ ...setting, content: contentFor(setting), seed: 1 });
}

/**
 * The rooms to keep of a game: its lobby, a start waiting for content, its results, and every phase
 * twice. One lot is with a TV and everyone there; the other is of a quick game on phones alone,
 * where the game allows that, just after a player dropped. The same code always saves the same rooms.
 */
export function roomsToKeep(safety: AnyGameSafety): KeptRoom[] {
  const { minPlayers: players, noTv } = safety.game;
  const withTv: Setting = { safety, copies: [], players, sharedScreen: true, items: ITEMS };
  const onPhones: Setting = { ...withTv, sharedScreen: noTv !== true, options: { length: "quick", pace: "relaxed" } };
  const starting = lobbyOf(withTv);
  starting.askToStart();
  const finished = openTable(withTv, 1);
  playOut(finished);
  const gone = noTv === true ? "on phones only, a player gone" : "a player gone";
  return [
    keep(lobbyOf(onPhones), "the lobby"),
    keep(starting, "a game starting"),
    ...phasesOf(withTv, "first", () => {}, "with a TV"),
    ...phasesOf(onPhones, "last", (table) => table.drop(table.roster[1] ?? ""), gone),
    keep(finished, "the results"),
  ];
}

// ---------- Telling whether the saved form changed ----------

/** A word such as a phase or an outcome, which the rules compare against. Names and ids have more to them. */
const KEYWORD = /^"[a-z]+(-[a-z]+)*"$/;

function kindOf(value: Json): string {
  if (value === null) return "null";
  if (Number.isFinite(value)) return "number";
  if (value === true || value === false) return "boolean";
  const text = JSON.stringify(value);
  return KEYWORD.test(text) ? text : "text";
}

function collectFields(value: Json, path: string, fields: Set<string>): void {
  if (!(value instanceof Object)) {
    fields.add(`${nameOf(path)}: ${kindOf(value)}`);
    return;
  }
  fields.add(`${nameOf(path)}: ${Array.isArray(value) ? "list" : "record"}`);
  for (const [key, inner] of Object.entries(value)) collectFields(inner, `${path}.${key}`, fields);
}

function fieldsOf(rooms: readonly KeptRoom[]): Set<string> {
  const fields = new Set<string>();
  for (const { data } of rooms) collectFields(JSON.parse(data), "room", fields);
  return fields;
}

/** Every field, type and keyword one release saves and the other does not. Empty when they save alike. */
export function changedFields(older: readonly KeptRoom[], newer: readonly KeptRoom[]): string[] {
  const [before, after] = [fieldsOf(older), fieldsOf(newer)];
  return [
    ...[...after].filter((field) => !before.has(field)).map((field) => `new: ${field}`),
    ...[...before].filter((field) => !after.has(field)).map((field) => `gone: ${field}`),
  ];
}

// ---------- Opening ----------

/** What the room knew when it was saved and does not know now. */
function forgotten(table: Table, memory: Memory): string[] {
  const now = memoryOf(table);
  return Object.entries(memory)
    .filter(([what, was]) => now[what] !== was)
    .map(([what, was]) => `${what} was ${JSON.stringify(was)} and is now ${JSON.stringify(now[what])}`);
}

/** Why the web app would refuse a view, or null when it draws it. */
function refusal(schema: z.ZodType, view: ActiveGameView["view"]): string | null {
  const [issue] = schema.safeParse(view).error?.issues ?? [];
  return issue === undefined ? null : `cannot draw the game: \`${issue.path.join(".")}\`: ${issue.message}`;
}

/** The first field with no value in what the room says about itself. The game's views have schemas for that. */
function blankIn(room: RoomView): string | null {
  const blanks: string[] = [];
  JSON.stringify({ ...room, game: null }, (field, value) => {
    if (value === undefined || Number.isNaN(value)) blanks.push(field);
    return value;
  });
  return blanks[0] === undefined ? null : `is sent no \`${blanks[0]}\``;
}

/** What is wrong with the game on one screen. Someone who is not playing has no view, and a TV room no stage. */
function brokenGame({ view, stage }: ActiveGameView, own: z.ZodType, host: z.ZodType): string | null {
  return (view === null ? null : refusal(own, view)) ?? (stage === null ? null : refusal(host, stage));
}

function brokenScreen(room: RoomView, { host, player }: AnyGameSafety["screens"]): string | null {
  const own = room.role === "host" ? host : player;
  return blankIn(room) ?? (room.game && brokenGame(room.game, own, host));
}

/** The first screen that would not show what it should. */
function brokenScreens(table: Table): string[] {
  const { screens } = table.safety;
  const tv = brokenScreen(table.tv(), screens);
  const phones = table.tv().players.map(({ id }) => brokenScreen(table.phone(id), screens));
  const phone = phones.find((problem) => problem !== null) ?? null;
  return [...(tv === null ? [] : [`the TV ${tv}`]), ...(phone === null ? [] : [`a phone ${phone}`])];
}

/** Everyone's phone finds its way back by the token it was given before the deploy. */
function comeBack(table: Table, tokens: KeptRoom["tokens"]): string[] {
  return Object.keys(tokens)
    .filter((playerId) => table.rejoin(playerId) !== playerId)
    .map((playerId) => `${playerId} comes back to a different seat`);
}

/** Plays the game on stage to its end, and stops at the first thing that goes wrong. */
function playOn(table: Table): string[] {
  const keeper = new ScoreKeeper(table);
  for (let moves = 0; moves < MAX_MOVES && table.playing; moves += 1) {
    const { phase } = table.state();
    if (table.step() === null) return [`the game gets stuck in "${phase}"`];
    keeper.check();
    const problems = [...keeper.problems, ...brokenScreens(table)];
    if (problems.length > 0) return problems.map((problem) => `after a move in "${phase}", ${problem}`);
  }
  return found([
    [table.playing, "the game never ends"],
    [!table.playing && table.result()?.completed !== true, "the game breaks off"],
  ]);
}

/** Each step a room takes after a deploy. Later ones mean nothing once an earlier one went wrong. */
function* steps(table: Table, { memory, tokens }: KeptRoom): Generator<string[]> {
  yield forgotten(table, memory);
  yield brokenScreens(table);
  yield comeBack(table, tokens);
  yield forgotten(table, memory);
  const content = contentFor({ safety: table.safety, copies: [], players: table.roster.length, sharedScreen: true, items: ITEMS });
  table.resume(content);
  // A room in its lobby, before a game or after one, has to be able to start the next.
  if (!table.playing) table.begin(content, table.askToStart());
  yield brokenScreens(table);
  yield playOn(table);
}

/**
 * Opens a room an older release saved, with this release's code: it still knows the scores and the
 * choices made, every phone gets its seat back, every screen can be drawn, and a game, the one it
 * was in or the next, plays to its end. Says what went wrong first, or nothing.
 */
export function openKept(safety: AnyGameSafety, kept: KeptRoom): string[] {
  try {
    const { tokens, ...saved } = kept;
    const table = Table.load({ ...saved, safety, tokens: new Map(Object.entries(tokens)) });
    for (const problems of steps(table, kept)) if (problems.length > 0) return problems;
    return [];
  } catch (error) {
    return [`it throws ${String(error)}`];
  }
}
