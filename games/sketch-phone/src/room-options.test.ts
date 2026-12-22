// What the room's length and pace do to a whole game, played by bots through the real room.
import type { RoomOptions } from "@opg/protocol";
import { phaseLengths } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { sketchPhone } from "./index";
import {
  DESCRIBE_MS,
  DRAW_MS,
  FAVOURITE_LANDED_MS,
  FAVOURITE_MS,
  PRESENT_MS,
  VOTE_MS,
  WRITE_MS,
} from "./state";

const CONTENT = {
  kind: "drawing-prompts" as const,
  items: Array.from({ length: 24 }, (_, i) => ({
    id: `prompt-${i}`,
    prompt: `drawing number ${i}`,
    houseTitles: [`house ${i} a`, `house ${i} b`, `house ${i} c`, `house ${i} d`],
  })),
};

/** The timers every visit to `phase` was given, and when each may be moved on. */
function visits(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return phaseLengths({ game: sketchPhone, content: CONTENT, players, seed: 7, options }).filter((each) => each.phase === phase);
}

/** The distinct timers `phase` was given over a game. */
function timers(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return [...new Set(visits(phase, options, players).map((each) => each.ms))];
}

describe("Sketch Phone's length and pace", () => {
  it("plays the same game when quick: its rounds follow its players", () => {
    const play = (options?: Partial<RoomOptions>) =>
      phaseLengths({ game: sketchPhone, content: CONTENT, players: 4, seed: 7, options });
    expect(play({ length: "quick" })).toEqual(play());
    expect(sketchPhone).not.toHaveProperty("quickMinutes");
  });

  it("runs on the usual timers by default", () => {
    expect(timers("write")).toEqual([WRITE_MS]);
    expect(timers("draw")).toEqual([DRAW_MS]);
    expect(timers("describe")).toEqual([DESCRIBE_MS]);
    expect(timers("vote")).toEqual([VOTE_MS]);
  });

  it("gives half as long again to write, draw, describe and vote when relaxed", () => {
    const relaxed = { pace: "relaxed" } as const;
    expect(timers("write", relaxed)).toEqual([WRITE_MS * 1.5]);
    expect(timers("draw", relaxed)).toEqual([DRAW_MS * 1.5]);
    expect(timers("describe", relaxed)).toEqual([DESCRIBE_MS * 1.5]);
    expect(timers("vote", relaxed)).toEqual([VOTE_MS * 1.5]);
    expect(timers("replay", relaxed)).toEqual([PRESENT_MS]);
    expect(timers("favourite", relaxed)).toEqual([FAVOURITE_MS]);
  });

  it("offers Next on a favourite, and leaves the replay to its presenter", () => {
    expect(visits("favourite").every((each) => each.nextMs === FAVOURITE_LANDED_MS)).toBe(true);
    expect(visits("replay").every((each) => each.nextMs === null)).toBe(true);
  });
});
