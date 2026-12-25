// Finds the secrets an entry forgot to list. No machine can tell a secret from a counter, but it can
// tell what the dice decided: two rooms that differ in their dice alone differ in exactly the fields
// the game deals. Any of those the TV is not showing yet, before the first reveal, is something the
// table does not know, so the entry has to list it as a secret or say that it is harmless.
import type { PlayerId } from "@opg/protocol";
import type { AnyGameSafety } from "./contract";
import { openTable, spread, type Beat, type Rehearsal, type Setting } from "./rehearsal";
import { Table, type Json, type SavedTable } from "./table";

type State = ReturnType<Table["state"]>;
/** Every value in a state that holds no others, by the keys that lead to it. */
type Leaves = Map<string, Json>;

/** Added to the dice or the seed: two rolls can agree by chance, four seldom do. */
const REROLLS = [101, 202, 303, 404];
/** How many moves of one kind to learn from, and how many moments of each visit to look at. */
const SAMPLES = 3;

function leavesOf(state: State): Leaves {
  const leaves: Leaves = new Map();
  const visit = (value: Json, path: string): void => {
    if (!(value instanceof Object)) leaves.set(path, value);
    else for (const [key, inner] of Object.entries(value)) visit(inner, path === "" ? key : `${path}.${key}`);
  };
  visit({ ...state }, "");
  return leaves;
}

/** A field's name for every item that has it: a key with a digit in it is an index or an id. */
function nameOf(path: string): string {
  return path.replace(/[^.]*\d[^.]*/g, "*");
}

/** The names of the fields that differ between two states. */
function changedNames(a: State, b: State): string[] {
  const [left, right] = [leavesOf(a), leavesOf(b)];
  const paths = [...new Set([...left.keys(), ...right.keys()])];
  return paths.filter((path) => left.get(path) !== right.get(path)).map(nameOf);
}

/** The beats that a game goes on from, each with the room as the next one finds it. */
function steps(beats: readonly Beat[]): { beat: Beat; next: Beat }[] {
  return beats.flatMap((beat, at) => {
    const next = beats[at + 1];
    return next === undefined ? [] : [{ beat, next }];
  });
}

/** What comes out differently when a move is played again with other dice. */
function rolledBy(before: SavedTable): string[] {
  const real = Table.load(before);
  real.step();
  return REROLLS.flatMap((roll) => {
    const other = Table.load(before);
    const rolled = other.withDice(other.dice() + roll);
    rolled.step();
    // Dice that end the game, or lead to another phase, change everything and say nothing.
    return real.playing && rolled.phase() === real.phase() ? changedNames(real.state(), rolled.state()) : [];
  });
}

/** Every field the game deals: when it is set up, and whenever its rules roll the dice after that. */
function dealtNames(setting: Setting, beats: readonly Beat[]): Set<string> {
  const deal = openTable(setting, 1).state();
  const atSetup = REROLLS.flatMap((roll) => changedNames(deal, openTable(setting, 1 + roll).state()));
  const rolls = steps(beats).filter(({ beat, next }) => Table.load(beat.before).dice() !== Table.load(next.before).dice());
  return new Set([...atSetup, ...rolls.flatMap(({ beat }) => rolledBy(beat.before))]);
}

/** Fields that hold what a player sent in secret. The rule on what players send looks after those. */
function sentNames({ actions }: AnyGameSafety, beats: readonly Beat[]): Set<string> {
  const sent = steps(beats).flatMap(({ beat: { visit, before, move }, next }) =>
    move !== "wait" && move.taken && visit === next.visit ? [{ type: move.action.type, before, after: next.before }] : [],
  );
  const secret = Object.keys(actions).filter((type) => actions[type] !== "open");
  const samples = secret.flatMap((type) => spread(sent.filter((each) => each.type === type), SAMPLES));
  return new Set(samples.flatMap(({ before, after }) => changedNames(Table.load(before).state(), Table.load(after).state())));
}

/** Another value of the same sort: another player for a player, and no longer the same for the rest. */
export function otherValue(value: Json, roster: readonly PlayerId[]): Json {
  if (value === true || value === false) return !value;
  if (roster.some((id) => id === value)) return roster.find((id) => id !== value) ?? null;
  return Number.isFinite(value) ? Number(value) + 1 : `${JSON.stringify(value)}~`;
}

/** The same JSON with the value these keys lead to swapped for another. */
function swapped(node: Json, [key, ...rest]: readonly string[], value: Json): Json {
  if (key === undefined) return value;
  if (Array.isArray(node)) return node.map((inner, at) => (String(at) === key ? swapped(inner, rest, value) : inner));
  if (!(node instanceof Object)) return node;
  return Object.fromEntries(Object.entries(node).map(([each, inner]) => [each, each === key ? swapped(inner, rest, value) : inner]));
}

/** Whether the TV would look different if this value were another. */
function isOnTv(table: Table, state: State, path: string, value: Json): boolean {
  const [field = "", ...keys] = path.split(".");
  const inner = new Map<string, Json>(Object.entries(state)).get(field) ?? null;
  const changed = table.withState({ ...state, [field]: swapped(inner, keys, otherValue(value, table.roster)) });
  try {
    return JSON.stringify(changed.tv()) !== JSON.stringify(table.tv());
  } catch {
    // A view that breaks on the value certainly reads it.
    return true;
  }
}

/** Moments from every phase before the first reveal, when nothing dealt has been spent yet. */
function beforeReveals(beats: readonly Beat[]): Beat[] {
  const reveal = beats.findIndex(({ before }) => Table.load(before).revealing);
  const early = reveal === -1 ? beats : beats.slice(0, reveal);
  const visits = [...new Set(early.map(({ visit }) => visit))];
  return visits.flatMap((visit) => spread(early.filter((beat) => beat.visit === visit), SAMPLES));
}

/** The dealt fields the TV is not showing at a moment, and that no secret on the list changes there. */
function hiddenAt({ before }: Beat, safety: AnyGameSafety, dealt: ReadonlySet<string>): string[] {
  const table = Table.load(before);
  const state = table.state();
  const listed = new Set(Object.values(safety.dealt).flatMap((secret) => changedNames(state, secret.change(state) ?? state)));
  // What is null has not been dealt yet.
  const left = [...leavesOf(state)].filter(([path, value]) => value !== null && dealt.has(nameOf(path)) && !listed.has(nameOf(path)));
  const hidden = new Set<string>();
  for (const [path, value] of left) if (!hidden.has(nameOf(path)) && !isOnTv(table, state, path, value)) hidden.add(nameOf(path));
  return [...hidden];
}

/** Every field the game deals and the TV does not show yet is a listed secret, or said to be harmless. */
export function checkUnlisted({ setting, games }: Rehearsal): string[] {
  const { safety } = setting;
  const beats = games[0]?.beats ?? [];
  const dealt = dealtNames(setting, beats);
  const harmless = new Set(safety.harmless);
  const sent = sentNames(safety, beats);
  const unlisted = new Map<string, string>();
  const open = new Set([...dealt].filter((name) => !harmless.has(name) && !sent.has(name)));
  for (const beat of beforeReveals(beats)) {
    for (const name of hiddenAt(beat, safety, open)) if (!unlisted.has(name)) unlisted.set(name, beat.phase);
  }
  return [
    ...Array.from(unlisted, ([name, phase]) => `the game deals \`${name}\` and the TV does not show it in "${phase}": list it in \`dealt\`, or in \`harmless\``),
    ...[...harmless].filter((name) => !dealt.has(name)).map((name) => `\`${name}\` is listed as harmless, but the game deals no such thing`),
  ];
}
