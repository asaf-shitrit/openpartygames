import { minutesMatchLength } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { imposter } from "./index";
import { lapsFor } from "./rules";
import {
  LAST_CHANCE_MS,
  QUICK_WORDS_PER_GAME,
  REVEAL_MS,
  RESULT_CAUGHT_MS,
  VOTE_MS,
  WORD_CHECK_MS,
  WORDS_PER_GAME,
} from "./state";

/**
 * Clue turns have no timer (CLUE_STALL_MS is only a backstop for a lost tap), so the table sets
 * the pace. One short phrase and an "I'm done" tap: about ten seconds a turn.
 */
const TYPICAL_CLUE_TURN_MS = 10_000;

/** The VIP ends the talk once it runs dry; DISCUSS_MS is only the backstop, so call it half. */
const TYPICAL_DISCUSS_MS = 45_000;

/** Every word: its laps of clues, a talk, the vote runs out, the imposter is caught and guesses. */
function nominalMs(players: number): number {
  return (
    WORDS_PER_GAME *
    (WORD_CHECK_MS +
      players * lapsFor(players) * TYPICAL_CLUE_TURN_MS +
      TYPICAL_DISCUSS_MS +
      VOTE_MS +
      REVEAL_MS +
      LAST_CHANCE_MS +
      RESULT_CAUGHT_MS)
  );
}

describe("Imposter's advertised length", () => {
  // Five players at two laps give more clues than eight at one, so both tables are checked.
  it.each([5, imposter.maxPlayers])("is within 20%% of what its phases add up to at %i players", (players) => {
    expect(minutesMatchLength(imposter.minutes, nominalMs(players))).toBe(true);
  });

  it.each([5, imposter.maxPlayers])("promises a quick game within 20%% too at %i players", (players) => {
    const quickMs = (nominalMs(players) / WORDS_PER_GAME) * QUICK_WORDS_PER_GAME;
    expect(minutesMatchLength(imposter.quickMinutes?.(players) ?? 0, quickMs)).toBe(true);
  });

  it("would catch a game picker that promised 5 minutes", () => {
    expect(minutesMatchLength(5, nominalMs(imposter.maxPlayers))).toBe(false);
  });
});
