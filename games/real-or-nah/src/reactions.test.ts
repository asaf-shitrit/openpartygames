// Which phases take reactions: the ones where everyone is only watching.
import { describe, expect, it } from "vitest";
import { isReactPhase } from "./types";

describe("isReactPhase", () => {
  it.each(["reveal"] as const)("is open during %s", (phase) => {
    expect(isReactPhase(phase)).toBe(true);
  });

  it.each(["write", "vote"] as const)("is closed during %s", (phase) => {
    expect(isReactPhase(phase)).toBe(false);
  });
});
