// What the room's length and pace do to a whole game, played by bots through the real room.
import type { RoomOptions } from "@opg/protocol";
import { phaseLengths } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { imposter } from "./index";
import {
  LAST_CHANCE_MS,
  QUICK_WORDS_PER_GAME,
  resultDurationMs,
  resultLandedMs,
  REVEAL_LANDED_MS,
  REVEAL_MS,
  VOTE_MS,
  WORD_CHECK_MS,
  WORDS_PER_GAME,
} from "./state";

const CONTENT = {
  kind: "word-pairs" as const,
  items: Array.from({ length: 12 }, (_, i) => ({ crew: `crew ${i}`, decoy: `decoy ${i}` })),
};

/** The timers every visit to `phase` was given, and when each may be moved on. */
function visits(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return phaseLengths({ game: imposter, content: CONTENT, players, seed: 7, options }).filter((each) => each.phase === phase);
}

/** The distinct timers `phase` was given over a game. */
function timers(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return [...new Set(visits(phase, options, players).map((each) => each.ms))];
}

describe("Imposter's length and pace", () => {
  it("plays six words on the usual timers by default", () => {
    expect(visits("vote")).toHaveLength(WORDS_PER_GAME);
    expect(timers("vote")).toEqual([VOTE_MS]);
    expect(timers("last-chance")).toEqual([LAST_CHANCE_MS]);
  });

  it("plays four words when quick", () => {
    expect(visits("vote", { length: "quick" })).toHaveLength(QUICK_WORDS_PER_GAME);
    expect(imposter.itemsNeeded?.(4, { length: "quick", pace: "normal" })).toBe(QUICK_WORDS_PER_GAME);
  });

  it("gives half as long again to vote and guess when relaxed, and leaves the beats alone", () => {
    expect(timers("vote", { pace: "relaxed" })).toEqual([VOTE_MS * 1.5]);
    expect(timers("last-chance", { pace: "relaxed" })).toEqual([LAST_CHANCE_MS * 1.5]);
    expect(timers("word-check", { pace: "relaxed" })).toEqual([WORD_CHECK_MS]);
    expect(timers("reveal", { pace: "relaxed" })).toEqual([REVEAL_MS]);
  });

  it("offers Next on reveals and results only, once their beat has landed", () => {
    expect(visits("reveal").every((each) => each.nextMs === REVEAL_LANDED_MS)).toBe(true);
    for (const phase of ["word-check", "clues", "vote", "last-chance"]) {
      expect(visits(phase).every((each) => each.nextMs === null)).toBe(true);
    }
    expect(visits("result").length).toBeGreaterThan(0);
    for (const { ms, nextMs } of visits("result")) expect(nextMs).toBeLessThan(ms ?? 0);
  });

  it.each([true, false, null])("lands a result before it ends (caught: %s)", (caught) => {
    expect(resultLandedMs(caught)).toBeLessThan(resultDurationMs(caught));
  });
});
