// A deploy can restart a room between any two messages. One room lives through a whole game; its
// twin is saved and restored before every single move. Nobody at either table may tell them apart.
//
// The Worker also plays many rooms on one copy of a game's code, and moves a room to a new copy when
// it restarts. So the first room shares its code with a neighbour who plays between its moves, and
// the twin finds itself on another copy each time: whatever a game keeps outside its saved state is
// overwritten for the one and missing for the other.
import type { AnyGameSafety } from "./contract";
import { changedField, changedScreens } from "./diff";
import { comeAndGo, MAX_MOVES, openTable, type Rehearsal, type Setting } from "./rehearsal";
import { TV, type Table } from "./table";

/** Far from the seeds a rehearsal uses, so the neighbours never play the same game. */
const NEXT_DOOR = 1000;

/**
 * The first thing that differs between two rooms, on a screen or in what they would save. The
 * order of saved fields may differ: JSON drops an unset field, which then comes back at the end.
 */
function difference(a: Table, b: Table): string | null {
  const [screen] = changedScreens(a, b, changedField);
  if (screen !== undefined) return `\`${screen.at}\` on ${screen.viewer === TV ? "the TV" : "a phone"}`;
  const saved = changedField(a.save().data, b.save().data);
  return saved === null ? null : `\`${saved}\` in the saved room`;
}

/** A room next door on the same copy of the game, always in the middle of a game of its own. */
class Neighbour {
  private readonly setting: Setting;
  private seed: number;
  private table: Table;

  constructor(setting: Setting, seed: number) {
    this.setting = setting;
    this.seed = seed;
    this.table = openTable(setting, seed);
  }

  step(): void {
    if (this.table.step() !== null && this.table.playing) return;
    this.seed += 1;
    this.table = openTable(this.setting, this.seed);
  }
}

/** Where a room and its restored twin part ways, or null when they never do. */
interface Parting {
  phase: string;
  at: string;
}

/** The copy of the game a restored room finds itself on: the next one each time, or always the same. */
function codeFor({ safety, copies }: Setting, move: number, isFresh: boolean): AnyGameSafety {
  return isFresh ? (copies[move % copies.length] ?? safety) : safety;
}

/** Makes the same move in both rooms, and says what came out differently. */
function stepBoth(steady: Table, restarted: Table): string | null {
  if (steady.step() === null) return "it gets stuck";
  restarted.step();
  return difference(steady, restarted);
}

/** Both rooms are dealt afresh: the steady one is never saved and reopened, so JSON never touches it. */
function playTwins(setting: Setting, seed: number, neighbour?: Neighbour): Parting | null {
  const isFresh = neighbour !== undefined;
  const steady = openTable(setting, seed);
  const restarted = openTable({ ...setting, safety: codeFor(setting, 1, isFresh) }, seed);
  for (let moves = 0; moves < MAX_MOVES && steady.playing; moves += 1) {
    const phase = steady.phase() ?? "";
    restarted.restart(codeFor(setting, moves, isFresh));
    neighbour?.step();
    for (const table of [steady, restarted]) comeAndGo(table, moves);
    const at = stepBoth(steady, restarted);
    if (at !== null) return { phase, at };
  }
  return null;
}

/** Says which of the two it was: a save that loses something, or something that was never in it. */
function explain(setting: Setting, seed: number): string[] {
  const parting = playTwins(setting, seed, new Neighbour(setting, seed + NEXT_DOOR));
  if (parting === null) return [];
  const lost = playTwins(setting, seed);
  if (lost !== null) return [`a room restored in "${lost.phase}" plays on differently: ${lost.at}`];
  return [`the game keeps something outside its saved state (a module variable?): next to another room, or on a fresh copy of the code, "${parting.phase}" plays on differently: ${parting.at}`];
}

/**
 * A room restored before every move of a game, each time on another copy of its code, shows, scores
 * and saves what an unbroken one does with another room beside it.
 */
export function checkRestore({ setting, games }: Rehearsal): string[] {
  if (setting.copies.length < 2) return ["the rule needs two fresh copies of the game's module"];
  return games.flatMap(({ seed }) => explain(setting, seed));
}
