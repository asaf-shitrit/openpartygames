import { minutesMatchLength } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { doodleBluff } from "./index";
import {
  drawMsFor,
  GALLERY_MS,
  REVEAL_MS,
  TITLE_MS,
  VOTE_MS,
  shownCount,
} from "./state";

/** One drawing window, every shown doodle's title and vote timers run out, then the gallery. */
function nominalMs(players: number, quick = false): number {
  return drawMsFor(players, quick) + shownCount(players, quick) * (TITLE_MS + VOTE_MS + REVEAL_MS) + GALLERY_MS;
}

/** The most players who draw two each: the longest game there is. */
const LONGEST_ROOM = 5;

describe("Doodle Bluff's advertised length", () => {
  it.each([LONGEST_ROOM, doodleBluff.maxPlayers])("is within 20%% of what the phases add up to for %i players", (players) => {
    expect(minutesMatchLength(doodleBluff.minutes, nominalMs(players))).toBe(true);
  });

  it("promises a quick game at the size that gains most from it", () => {
    expect(minutesMatchLength(doodleBluff.quickMinutes?.(LONGEST_ROOM) ?? 0, nominalMs(LONGEST_ROOM, true))).toBe(true);
  });

  it("no other room size runs longer than the longest one", () => {
    for (let n = doodleBluff.minPlayers; n <= doodleBluff.maxPlayers; n += 1) {
      expect(nominalMs(n)).toBeLessThanOrEqual(nominalMs(LONGEST_ROOM));
    }
  });

  it.each([LONGEST_ROOM, doodleBluff.maxPlayers])("would catch a game picker that promised %i players 5 minutes", (players) => {
    expect(minutesMatchLength(5, nominalMs(players))).toBe(false);
  });
});
