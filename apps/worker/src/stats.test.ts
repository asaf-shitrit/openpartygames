import { describe, expect, it } from "vitest";
import {
  DAILY_ROOM_SQL,
  dailyRoomParams,
  matchParams,
  MATCH_STATS_SQL,
  recordMatch,
  RELEASE_ROOM_SQL,
  UNMETERED_MATCH_STATS_SQL,
  withinCap,
} from "./stats";

describe("withinCap", () => {
  it("is true while the conditional upsert returns a row", () => {
    expect(withinCap([{ count: 1 }])).toBe(true);
  });

  it("is false when the cap denied the day (no row written)", () => {
    expect(withinCap([])).toBe(false);
  });

  it("counts the day with one atomic upsert that can refuse to increment", () => {
    expect(DAILY_ROOM_SQL).toContain("ON CONFLICT(day) DO UPDATE");
    expect(DAILY_ROOM_SQL).toContain("WHERE daily_rooms.count < ?");
    expect(dailyRoomParams("2026-09-11", 150)).toEqual(["2026-09-11", 150]);
  });

  it("gives one counted room back without ever going below zero", () => {
    expect(RELEASE_ROOM_SQL).toContain("count = count - 1");
    expect(RELEASE_ROOM_SQL).toContain("count > 0");
  });
});

describe("matchParams", () => {
  it("binds the finished game and stores completed as 1/0", () => {
    expect(
      matchParams({
        gameId: "imposter",
        playerCount: 5,
        durationMs: 90_000,
        completed: true,
        finishedAt: 1_700_000_000_000,
        awakeEstimateMs: 4_200,
        awakePartial: false,
      }),
    ).toEqual(["imposter", 5, 90_000, 1, 1_700_000_000_000, 4_200, 0]);

    expect(
      matchParams({
        gameId: "real-or-nah",
        playerCount: 3,
        durationMs: 1,
        completed: false,
        finishedAt: 2,
        awakeEstimateMs: null,
        awakePartial: true,
      }),
    ).toEqual(["real-or-nah", 3, 1, 0, 2, null, 1]);
    expect(MATCH_STATS_SQL).toContain("INTO match_stats");
  });
});

/** A D1 stand-in that refuses the metered insert with the given error. */
function refusingDb(message: string) {
  const ran: string[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: () => ({
        run: async () => {
          ran.push(sql);
          if (sql === MATCH_STATS_SQL) throw new Error(message);
        },
      }),
    }),
  };
  return { db, ran };
}

describe("recordMatch", () => {
  const FINISHED = {
    gameId: "imposter",
    playerCount: 4,
    durationMs: 60_000,
    completed: true,
    finishedAt: 5,
    awakeEstimateMs: 1_500,
    awakePartial: false,
  };

  it("still records the game when the awake columns are not there yet", async () => {
    const { db, ran } = refusingDb(
      "D1_ERROR: table match_stats has no column named awake_estimate_ms: SQLITE_ERROR",
    );

    await recordMatch(db, FINISHED);

    expect(ran).toEqual([MATCH_STATS_SQL, UNMETERED_MATCH_STATS_SQL]);
  });

  it("does not try again after any other failure, which may have written the row", async () => {
    const { db, ran } = refusingDb("D1_ERROR: Network connection lost.");

    await expect(recordMatch(db, FINISHED)).rejects.toThrow("connection lost");

    expect(ran).toEqual([MATCH_STATS_SQL]);
  });
});
