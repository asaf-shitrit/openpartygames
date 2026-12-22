// What the room's length and pace do to a whole game, played by bots through the real room.
import type { RoomOptions } from "@opg/protocol";
import { phaseLengths } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { realOrNah } from "./index";
import { FACTS_PER_GAME, QUICK_FACTS_PER_GAME, VOTE_MS, WRITE_MS } from "./types";

const CONTENT = {
  kind: "facts" as const,
  items: Array.from({ length: 12 }, (_, i) => ({
    id: `fact-${i}`,
    prompt: `Fact ${i} is ____.`,
    answer: `truth ${i}`,
    alternates: [],
    decoys: [`decoy ${i} a`, `decoy ${i} b`, `decoy ${i} c`],
    source: { title: "Source", url: "https://example.com" },
  })),
};

/** The timers every visit to `phase` was given, and when each may be moved on. */
function visits(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return phaseLengths({ game: realOrNah, content: CONTENT, players, seed: 7, options }).filter((each) => each.phase === phase);
}

/** The distinct timers `phase` was given over a game. */
function timers(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return [...new Set(visits(phase, options, players).map((each) => each.ms))];
}

describe("Real or Nah's length and pace", () => {
  it("plays six facts on the usual timers by default", () => {
    expect(visits("write")).toHaveLength(FACTS_PER_GAME);
    expect(timers("write")).toEqual([WRITE_MS]);
    expect(timers("vote")).toEqual([VOTE_MS]);
  });

  it("plays four facts when quick", () => {
    expect(visits("write", { length: "quick" })).toHaveLength(QUICK_FACTS_PER_GAME);
    expect(realOrNah.itemsNeeded?.(4, { length: "quick", pace: "normal" })).toBe(QUICK_FACTS_PER_GAME);
  });

  it("gives half as long again to write and vote when relaxed, and leaves the reveal alone", () => {
    expect(timers("write", { pace: "relaxed" })).toEqual([WRITE_MS * 1.5]);
    expect(timers("vote", { pace: "relaxed" })).toEqual([VOTE_MS * 1.5]);
    expect(visits("reveal", { pace: "relaxed" })).toEqual(visits("reveal"));
  });

  it("offers Next only inside a reveal", () => {
    expect(visits("reveal")).toHaveLength(FACTS_PER_GAME);
    for (const { ms, nextMs } of visits("reveal")) {
      expect(nextMs).toBeGreaterThan(0);
      expect(nextMs).toBeLessThan(ms ?? 0);
    }
    expect([...visits("write"), ...visits("vote")].every((each) => each.nextMs === null)).toBe(true);
  });
});
