// What the room's length and pace do to a whole game, played by bots through the real room.
import type { RoomOptions } from "@opg/protocol";
import { phaseLengths } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { mostLikelyTo } from "./index";
import { QUICK_ROUNDS_PER_GAME, REVEAL_LANDED_MS, REVEAL_MS, ROUNDS_PER_GAME, VOTE_MS } from "./state";

const CONTENT = {
  kind: "superlatives" as const,
  items: Array.from({ length: 24 }, (_, i) => ({ id: `prompt-${i}`, prompt: `do thing number ${i}` })),
};

/** The timers every visit to `phase` was given, and when each may be moved on. */
function visits(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return phaseLengths({ game: mostLikelyTo, content: CONTENT, players, seed: 7, options }).filter((each) => each.phase === phase);
}

/** The distinct timers `phase` was given over a game. */
function timers(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return [...new Set(visits(phase, options, players).map((each) => each.ms))];
}

describe("Most Likely To's length and pace", () => {
  it("plays ten rounds on the usual timers by default", () => {
    expect(visits("vote")).toHaveLength(ROUNDS_PER_GAME);
    expect(timers("vote")).toEqual([VOTE_MS]);
    expect(timers("reveal")).toEqual([REVEAL_MS]);
    expect(phaseLengths({ game: mostLikelyTo, content: CONTENT, players: 4, seed: 7, options: { length: "standard", pace: "normal" } }))
      .toEqual(phaseLengths({ game: mostLikelyTo, content: CONTENT, players: 4, seed: 7 }));
  });

  it("plays six rounds when quick, on the same timers", () => {
    expect(visits("vote", { length: "quick" })).toHaveLength(QUICK_ROUNDS_PER_GAME);
    expect(timers("vote", { length: "quick" })).toEqual([VOTE_MS]);
    expect(mostLikelyTo.itemsNeeded?.(4, { length: "quick", pace: "normal" })).toBe(QUICK_ROUNDS_PER_GAME);
  });

  it("still doubles only the last two rounds when quick", () => {
    const multipliers: number[] = [];
    const recording: typeof mostLikelyTo = {
      ...mostLikelyTo,
      onDeadline(state, ctx) {
        if (state.reveal) multipliers.push(mostLikelyTo.hostView(state, { now: ctx.now }).pointsMultiplier ?? 1);
        return mostLikelyTo.onDeadline(state, ctx);
      },
    };
    phaseLengths({ game: recording, content: CONTENT, players: 4, seed: 7, options: { length: "quick" } });
    expect(multipliers).toEqual([1, 1, 1, 1, 2, 2]);
  });

  it("gives half as long again to vote when relaxed, and the reveal a longer tail", () => {
    expect(timers("vote", { pace: "relaxed" })).toEqual([VOTE_MS * 1.5]);
    expect(timers("reveal", { pace: "relaxed" })).toEqual([REVEAL_MS + 6000]);
    expect(visits("vote", { pace: "relaxed" })).toHaveLength(ROUNDS_PER_GAME);
  });

  it("offers Next on a reveal once the points are in, never on a vote", () => {
    expect(visits("reveal").every((each) => each.nextMs === REVEAL_LANDED_MS)).toBe(true);
    expect(visits("vote").every((each) => each.nextMs === null)).toBe(true);
  });
});
