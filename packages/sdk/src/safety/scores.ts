// Watches the scores of a game while it is played, as the room reports them on its screens.
import type { PlayerId } from "@opg/protocol";
import { MAX_MOVES, playOut, type Moment, type Rehearsal } from "./rehearsal";
import { Table } from "./table";

interface Standing {
  phase: string;
  totals: Record<PlayerId, number>;
  /** What each phone says its player earned on the reveal on stage. */
  points: Map<PlayerId, number>;
  /** Whether every phone shows the TV's totals. */
  agreed: boolean;
}

function standingOf(table: Table): Standing | null {
  const stage = table.stage();
  if (stage === null) return null;
  const totals = JSON.stringify(stage.totals);
  const points = new Map<PlayerId, number>();
  let agreed = true;
  for (const id of table.roster) {
    const view = table.view(id);
    if (view === null) continue;
    points.set(id, table.safety.points(view) ?? 0);
    agreed &&= JSON.stringify(view.totals) === totals;
  }
  return { phase: stage.phase, totals: stage.totals, points, agreed };
}

/**
 * Compares the scores before and after every move. Points may only land as a phase begins, that
 * phase must be one the room watches, and each phone must show exactly what its player was paid.
 */
export class ScoreKeeper {
  readonly problems = new Set<string>();
  private readonly table: Table;
  private last: Standing | null;
  /** True once anyone has been paid, so a game that never scores is not taken for a sound one. */
  paid = false;

  constructor(table: Table) {
    this.table = table;
    this.last = standingOf(table);
  }

  /** Call after every move. */
  check(): void {
    const before = this.last;
    if (before === null) return;
    const now = standingOf(this.table);
    this.last = now;
    if (now === null) this.checkFinal(before);
    else if (now.phase === before.phase) this.checkStill(before, now);
    else this.checkPaid(before, now);
    if (now !== null && Object.keys(now.totals).length !== this.table.roster.length) {
      this.problems.add(`the totals in "${now.phase}" do not list exactly the players still in the game`);
    }
    if (now?.agreed === false) this.problems.add(`a phone and the TV show different totals in "${now.phase}"`);
  }

  private checkStill(before: Standing, now: Standing): void {
    for (const id of this.table.roster) {
      if (now.totals[id] !== before.totals[id]) this.problems.add(`a total changed in the middle of "${now.phase}"`);
      if (now.points.get(id) !== before.points.get(id)) this.problems.add(`the points shown changed in the middle of "${now.phase}"`);
    }
  }

  private checkPaid(before: Standing, now: Standing): void {
    for (const id of this.table.roster) {
      const gained = (now.totals[id] ?? 0) - (before.totals[id] ?? 0);
      const shown = now.points.get(id) ?? 0;
      if (gained !== shown) this.problems.add(`"${now.phase}" shows a player ${shown} points and adds ${gained}`);
      if (gained !== 0) this.notePayment(now.phase);
    }
  }

  private notePayment(phase: string): void {
    this.paid = true;
    if (!this.table.revealing) this.problems.add(`points land in "${phase}", which is no reveal`);
  }

  private checkFinal(before: Standing): void {
    const result = this.table.result();
    const wrong = this.table.roster.filter((id) => result?.scores[id] !== before.totals[id]);
    if (wrong.length > 0) this.problems.add(`the final scores differ from the last totals shown in "${before.phase}"`);
    if (Object.keys(result?.scores ?? {}).length !== this.table.roster.length) {
      this.problems.add("the final scores do not list exactly the players still in the game");
    }
  }
}

/** Plays a game out with its scores watched. Returns what went wrong, and whether it ended. */
export function playWatched(table: Table, keeper: ScoreKeeper, ids?: () => readonly PlayerId[]): boolean {
  return playOut(table, () => keeper.check(), ids);
}

/** Kicks each player in turn at a moment of a reveal, and watches the scores of the rest. */
function kickDuring(moment: Moment): string[] {
  const { roster, vipId } = Table.load(moment.at);
  return roster.filter((id) => id !== vipId).flatMap((id) => {
    const table = Table.load(moment.at);
    const keeper = new ScoreKeeper(table);
    table.kick(id);
    if (!table.playing) return [];
    keeper.check();
    return Array.from(keeper.problems, (problem) => `${problem}, after a kick ${moment.label}`);
  });
}

/** Points land with the reveal that shows them, stay put after it, and add up to the final scores. */
export function checkScores({ games, moments }: Rehearsal): string[] {
  const problems = new Set<string>();
  let paid = false;
  for (const { beats } of games) {
    const [start] = beats;
    if (start === undefined) continue;
    const table = Table.load(start.before);
    const keeper = new ScoreKeeper(table);
    if (!playWatched(table, keeper)) problems.add(`the game did not finish in ${MAX_MOVES} moves`);
    for (const problem of keeper.problems) problems.add(problem);
    paid ||= keeper.paid;
  }
  if (!paid) problems.add("nobody scored in any game, so the scores were never tested");
  for (const moment of moments) for (const problem of kickDuring(moment)) problems.add(problem);
  return [...problems];
}
