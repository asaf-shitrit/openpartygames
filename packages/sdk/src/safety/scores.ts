// Watches the scores of a game while it is played, as the room reports them on its screens.
import type { PlayerId } from "@opg/protocol";
import { found } from "./diff";
import { MAX_MOVES, openTable, playOut, type Moment, type Rehearsal } from "./rehearsal";
import { Table } from "./table";

interface Standing {
  phase: string;
  totals: Record<PlayerId, number>;
  /** What each phone says its player earned on the reveal on stage. */
  points: Record<PlayerId, number>;
  /** Whether every phone shows the TV's totals. */
  agreed: boolean;
}

function standingOf(table: Table): Standing | null {
  const stage = table.stage();
  if (stage === null) return null;
  const views = table.roster.map((id) => ({ id, view: table.view(id) }));
  const points = Object.fromEntries(views.map(({ id, view }) => [id, (view && table.safety.points(view)) ?? 0]));
  const totals = JSON.stringify(stage.totals);
  const agreed = views.every(({ view }) => view === null || JSON.stringify(view.totals) === totals);
  return { phase: stage.phase, totals: stage.totals, points, agreed };
}

/** What a record holds for a player; one who is not in it has nothing. */
function amount(record: Record<PlayerId, number>, id: PlayerId): number {
  return record[id] ?? 0;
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
    const now = standingOf(this.table);
    this.last = now;
    if (before === null) return;
    if (now === null) this.checkFinal(before);
    else this.checkMove(before, now);
  }

  private note(checks: Parameters<typeof found>[0]): void {
    for (const problem of found(checks)) this.problems.add(problem);
  }

  private checkMove(before: Standing, now: Standing): void {
    if (now.phase === before.phase) this.checkStill(before, now);
    else this.checkPaid(before, now);
    this.note([
      [!this.lists(now.totals), `the totals in "${now.phase}" do not list exactly the players still in the game`],
      [!now.agreed, `a phone and the TV show different totals in "${now.phase}"`],
    ]);
  }

  /** Whether the scores are those of the players still in the game, and nobody else's. */
  private lists(scores: Record<PlayerId, number>): boolean {
    return Object.keys(scores).length === this.table.roster.length;
  }

  private checkStill(before: Standing, now: Standing): void {
    const { roster } = this.table;
    this.note([
      [roster.some((id) => now.totals[id] !== before.totals[id]), `a total changed in the middle of "${now.phase}"`],
      [roster.some((id) => now.points[id] !== before.points[id]), `the points shown changed in the middle of "${now.phase}"`],
    ]);
  }

  private checkPaid(before: Standing, now: Standing): void {
    for (const id of this.table.roster) {
      const gained = amount(now.totals, id) - amount(before.totals, id);
      const shown = amount(now.points, id);
      this.paid ||= gained !== 0;
      this.note([
        [gained !== shown, `"${now.phase}" shows a player ${shown} points and adds ${gained}`],
        [gained !== 0 && !this.table.revealing, `points land in "${now.phase}", which is no reveal`],
      ]);
    }
  }

  private checkFinal(before: Standing): void {
    const scores = this.table.result()?.scores ?? {};
    this.note([
      [this.table.roster.some((id) => scores[id] !== before.totals[id]), `the final scores differ from the last totals shown in "${before.phase}"`],
      [!this.lists(scores), "the final scores do not list exactly the players still in the game"],
    ]);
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
export function checkScores({ setting, games, moments }: Rehearsal): string[] {
  const keepers = games.map(({ seed }) => {
    const table = openTable(setting, seed);
    const keeper = new ScoreKeeper(table);
    return { keeper, finished: playWatched(table, keeper) };
  });
  const problems = [
    ...keepers.flatMap(({ keeper }) => [...keeper.problems]),
    ...found([
      [keepers.some(({ finished }) => !finished), `the game did not finish in ${MAX_MOVES} moves`],
      [!keepers.some(({ keeper }) => keeper.paid), "nobody scored in any game, so the scores were never tested"],
    ]),
    ...moments.flatMap(kickDuring),
  ];
  return [...new Set(problems)];
}
