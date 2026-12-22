import { describe, expect, it } from "vitest";
import { REACTION_COOLDOWN_MS } from "@opg/protocol";
import { takeReaction, type ReactionTimes } from "./reaction-cooldown";

describe("takeReaction", () => {
  it("allows one reaction per cooldown for each player", () => {
    const times: ReactionTimes = new Map();
    expect(takeReaction(times, "ada", 0)).toBe(true);
    expect(takeReaction(times, "ada", REACTION_COOLDOWN_MS - 1)).toBe(false);
    expect(takeReaction(times, "bo", REACTION_COOLDOWN_MS - 1)).toBe(true);
    expect(takeReaction(times, "ada", REACTION_COOLDOWN_MS)).toBe(true);
  });

  it("does not make a player who keeps tapping wait longer", () => {
    const times: ReactionTimes = new Map();
    takeReaction(times, "ada", 0);
    takeReaction(times, "ada", REACTION_COOLDOWN_MS - 1);
    expect(takeReaction(times, "ada", REACTION_COOLDOWN_MS)).toBe(true);
  });

  it("keeps nobody whose cooldown has run out", () => {
    const times: ReactionTimes = new Map();
    takeReaction(times, "ada", 0);
    takeReaction(times, "bo", REACTION_COOLDOWN_MS);
    expect([...times.keys()]).toEqual(["bo"]);
  });
});
