// A deploy can restart a room between any two messages. One room lives through a whole game; its
// twin is saved and restored before every single move. Nobody at either table may tell them apart.
import { changedField } from "./diff";
import { MAX_MOVES, openTable, type Rehearsal, type Setting } from "./rehearsal";
import { TV, type Table } from "./table";

/** When one player's phone drops, and for how many moves: a grace clock has to survive a restart too. */
const DROP_EVERY = 12;
const GONE_FOR = 3;

/**
 * The first thing that differs between two rooms, on a screen or in what they would save. The
 * order of saved fields may differ: JSON drops an unset field, which then comes back at the end.
 */
function difference(a: Table, b: Table): string | null {
  const others = b.frames();
  for (const [index, frame] of a.frames().entries()) {
    const at = changedField(frame.json, others[index]?.json ?? "null");
    if (at !== null) return `\`${at}\` on ${frame.viewer === TV ? "the TV" : "a phone"}`;
  }
  const saved = changedField(a.save().data, b.save().data);
  return saved === null ? null : `\`${saved}\` in the saved room`;
}

/** Drops and returns the second player on a schedule both tables share. */
function comeAndGo(table: Table, moves: number): void {
  const playerId = table.roster[1] ?? "";
  if (moves % DROP_EVERY === DROP_EVERY - GONE_FOR) table.drop(playerId);
  if (moves > 0 && moves % DROP_EVERY === 0) table.rejoin(playerId);
}

/** Both rooms are dealt afresh: the steady one is never saved and reopened, so JSON never touches it. */
function playTwins(setting: Setting, seed: number): string | null {
  const steady = openTable(setting, seed);
  const restarted = openTable(setting, seed);
  for (let moves = 0; moves < MAX_MOVES && steady.playing; moves += 1) {
    const phase = steady.phase() ?? "";
    restarted.restart();
    for (const table of [steady, restarted]) comeAndGo(table, moves);
    if (steady.step() === null) return `the game got stuck in "${phase}"`;
    restarted.step();
    const at = difference(steady, restarted);
    if (at !== null) return `a room restored in "${phase}" plays on differently: ${at}`;
  }
  return null;
}

/** A room restored before every move of a game shows, scores and saves what an unbroken one does. */
export function checkRestore({ setting, games }: Rehearsal): string[] {
  return games.map(({ seed }) => playTwins(setting, seed)).filter((problem) => problem !== null);
}
