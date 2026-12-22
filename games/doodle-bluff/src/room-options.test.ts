// What the room's length and pace do to a whole game, played by bots through the real room.
import type { RoomOptions } from "@opg/protocol";
import { phaseLengths } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { doodleBluff } from "./index";
import {
  DRAW_MS,
  DRAW_SINGLE_MS,
  GALLERY_LANDED_MS,
  GALLERY_MS,
  REVEAL_LANDED_MS,
  REVEAL_MS,
  TITLE_MS,
  VOTE_MS,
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
  return phaseLengths({ game: doodleBluff, content: CONTENT, players, seed: 7, options }).filter((each) => each.phase === phase);
}

/** The distinct timers `phase` was given over a game. */
function timers(phase: string, options?: Partial<RoomOptions>, players = 4) {
  return [...new Set(visits(phase, options, players).map((each) => each.ms))];
}

describe("Doodle Bluff's length and pace", () => {
  it("deals four players two drawings each on the usual timers by default", () => {
    expect(visits("reveal")).toHaveLength(8);
    expect(timers("draw")).toEqual([DRAW_MS]);
    expect(timers("title")).toEqual([TITLE_MS]);
    expect(timers("vote")).toEqual([VOTE_MS]);
    expect(timers("reveal")).toEqual([REVEAL_MS]);
    expect(timers("gallery")).toEqual([GALLERY_MS]);
  });

  it("deals them one each when quick, with the time one drawing gets", () => {
    expect(visits("reveal", { length: "quick" })).toHaveLength(4);
    expect(timers("draw", { length: "quick" })).toEqual([DRAW_SINGLE_MS]);
    expect(doodleBluff.itemsNeeded?.(4, { length: "quick", pace: "normal" })).toBe(4);
  });

  it("has no quick version from six players up, who already draw one each", () => {
    expect([3, 5, 6, 8].map((n) => doodleBluff.quickMinutes?.(n) ?? null)).toEqual([8, 8, null, null]);
    expect(visits("reveal", { length: "quick" }, 6)).toEqual(visits("reveal", {}, 6));
  });

  it("gives half as long again to draw, title and vote when relaxed", () => {
    expect(timers("draw", { pace: "relaxed" })).toEqual([DRAW_MS * 1.5]);
    expect(timers("title", { pace: "relaxed" })).toEqual([TITLE_MS * 1.5]);
    expect(timers("vote", { pace: "relaxed" })).toEqual([VOTE_MS * 1.5]);
    expect(timers("reveal", { pace: "relaxed" })).toEqual([REVEAL_MS + 6000]);
    expect(timers("gallery", { pace: "relaxed" })).toEqual([GALLERY_MS]);
  });

  it("offers Next on reveals and the gallery only", () => {
    expect(visits("reveal").every((each) => each.nextMs === REVEAL_LANDED_MS)).toBe(true);
    expect(visits("gallery").map((each) => each.nextMs)).toEqual([GALLERY_LANDED_MS]);
    for (const phase of ["draw", "title", "vote"]) {
      expect(visits(phase).every((each) => each.nextMs === null)).toBe(true);
    }
  });
});
