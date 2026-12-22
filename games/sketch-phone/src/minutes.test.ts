import { minutesMatchLength } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { sketchPhone } from "./index";
import { DESCRIBE_MS, DRAW_MS, FAVOURITE_MS, VOTE_MS, WRITE_MS } from "./state";
import { stepKind, wordsEndingChainLength } from "@opg/sdk";

/**
 * The presenter sets the replay's pace (PRESENT_MS is only a backstop for a lost tap): about four
 * seconds a link, a glance at a phrase and a longer laugh at a drawing.
 */
const TYPICAL_LINK_MS = 4_000;

/** Every phase but the replay runs to its deadline once, at a full table. */
function nominalMs(players: number): number {
  const links = wordsEndingChainLength(players);
  let total = WRITE_MS;
  for (let round = 1; round < links; round += 1) {
    total += stepKind(round) === "drawing" ? DRAW_MS : DESCRIBE_MS;
  }
  total += players * (links * TYPICAL_LINK_MS + VOTE_MS + FAVOURITE_MS);
  return total;
}

describe("Sketch Phone's advertised length", () => {
  it("is within 20% of what its phases add up to at eight players", () => {
    expect(sketchPhone.minutes).toBe(15);
    expect(minutesMatchLength(sketchPhone.minutes, nominalMs(sketchPhone.maxPlayers))).toBe(true);
  });

  it("would catch a game picker that promised 5 minutes", () => {
    expect(minutesMatchLength(5, nominalMs(sketchPhone.maxPlayers))).toBe(false);
  });
});
