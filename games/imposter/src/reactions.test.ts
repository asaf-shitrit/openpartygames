// Which phases take reactions: the ones where everyone is only watching.
import { describe, expect, it } from "vitest";
import { isReactPhase } from "./state";

describe("isReactPhase", () => {
  it.each(["reveal", "result"] as const)("is open during %s", (phase) => {
    expect(isReactPhase(phase)).toBe(true);
  });

  it.each(["word-check", "clues", "vote", "last-chance"] as const)("is closed during %s", (phase) => {
    expect(isReactPhase(phase)).toBe(false);
  });
});
