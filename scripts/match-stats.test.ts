import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  MATCH_STATS_SQL,
  matchParams,
  recordMatch,
  UNMETERED_MATCH_STATS_SQL,
  unmeteredMatchParams,
  type MatchStats,
  type StatsDatabase,
} from "../apps/worker/src/stats";

const rootDir = fileURLToPath(new URL("..", import.meta.url));

/** A database with the first `count` migrations applied, in order. */
function migrated(count: number): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  migrate(db, 0, count);
  return db;
}

function migrate(db: DatabaseSync, from: number, to: number): void {
  const dir = path.join(rootDir, "apps/worker/migrations");
  for (const file of fs.readdirSync(dir).toSorted().slice(from, to))
    db.exec(fs.readFileSync(path.join(dir, file), "utf8"));
}

/** The query exactly as the README prints it. */
function readmeQuery(): string {
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  const query = /```sql\n(?<sql>[\s\S]*?)```/u.exec(readme)?.groups?.sql;
  if (!query) throw new Error("the README has no SQL query");
  return query;
}

function asStatsDatabase(db: DatabaseSync): StatsDatabase {
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        run: async () => db.prepare(sql).run(...values),
      }),
    }),
  };
}

const WHOLE: MatchStats = {
  gameId: "imposter",
  playerCount: 4,
  durationMs: 600_000,
  completed: true,
  finishedAt: 1,
  awakeEstimateMs: 10_000,
  awakePartial: false,
};
const PARTIAL: MatchStats = { ...WHOLE, awakeEstimateMs: null, awakePartial: true };

describe("match_stats", () => {
  it("records a game before the awake columns exist", async () => {
    const db = migrated(1);

    await recordMatch(asStatsDatabase(db), WHOLE);

    expect(db.prepare("SELECT game_id, duration_ms FROM match_stats").all()).toEqual([
      { game_id: "imposter", duration_ms: 600_000 },
    ]);
  });

  it("averages whole counts only, and leaves out games from before they were measured", () => {
    const db = migrated(1);
    db.prepare(UNMETERED_MATCH_STATS_SQL).run(...unmeteredMatchParams(WHOLE));
    migrate(db, 1, 2);
    // The Worker still live during a deploy keeps writing the old row to the new table.
    db.prepare(UNMETERED_MATCH_STATS_SQL).run(...unmeteredMatchParams(WHOLE));
    const insert = db.prepare(MATCH_STATS_SQL);
    insert.run(...matchParams(WHOLE));
    insert.run(...matchParams({ ...WHOLE, awakeEstimateMs: 30_000 }));
    insert.run(...matchParams(PARTIAL));
    insert.run(...matchParams({ ...WHOLE, completed: false, awakeEstimateMs: 1 }));
    insert.run(...matchParams({ ...PARTIAL, gameId: "doodle-bluff" }));

    expect(db.prepare(readmeQuery()).all()).toEqual([
      {
        game_id: "imposter",
        games_measured: 2,
        games_partial: 1,
        avg_awake_s: 20,
        avg_gb_s: 2.56,
        pct_of_worst_case: 2.29,
      },
      {
        game_id: "doodle-bluff",
        games_measured: 0,
        games_partial: 1,
        avg_awake_s: null,
        avg_gb_s: null,
        pct_of_worst_case: null,
      },
    ]);
  });
});
