import { describe, expect, it } from "vitest";
import { ROOMY_OPTION_LIMIT, voteCardDensity } from "./vote-layout";

describe("voteCardDensity", () => {
  it("keeps the design's size for up to two rows of cards", () => {
    expect(voteCardDensity(4).fontSize).toBe(44);
    expect(voteCardDensity(ROOMY_OPTION_LIMIT)).toEqual(voteCardDensity(4));
  });

  it("fits eight lies and the truth on two rows by going five to a row", () => {
    const roomy = voteCardDensity(ROOMY_OPTION_LIMIT);
    const tight = voteCardDensity(ROOMY_OPTION_LIMIT + 1);
    expect(tight.fontSize).toBeLessThan(roomy.fontSize);
    // Five cards and four gaps inside the 1920px stage less its 72px margins either side.
    expect(5 * tight.width + 4 * tight.gap).toBeLessThanOrEqual(1920 - 2 * 72);
    expect(6 * tight.width + 5 * tight.gap).toBeGreaterThan(1920 - 2 * 72);
  });

  it("never goes below the TV's 28px floor", () => {
    expect(voteCardDensity(20).fontSize).toBeGreaterThanOrEqual(28);
  });
});
