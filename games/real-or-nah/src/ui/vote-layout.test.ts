import { describe, expect, it } from "vitest";
import { ROOMY_OPTION_LIMIT, ROOMY_TEXT_LIMIT, voteCardDensity } from "./vote-layout";

const short = (count: number) => Array.from({ length: count }, () => "cane toads");
const longLie = "W".repeat(ROOMY_TEXT_LIMIT + 1);
const roomy = voteCardDensity(short(4));

describe("voteCardDensity", () => {
  it("keeps the design's size for up to two rows of short cards", () => {
    expect(roomy.fontSize).toBe(44);
    expect(voteCardDensity(short(ROOMY_OPTION_LIMIT))).toEqual(roomy);
    expect(voteCardDensity([...short(7), "W".repeat(ROOMY_TEXT_LIMIT)])).toEqual(roomy);
  });

  it("keeps the design's size for one row, however long its lies", () => {
    expect(voteCardDensity([...short(3), longLie])).toEqual(roomy);
  });

  it("goes five to a row once a second row holds a long lie", () => {
    expect(voteCardDensity([...short(4), longLie]).fontSize).toBeLessThan(roomy.fontSize);
  });

  it("fits eight lies and the truth on two rows by going five to a row", () => {
    const tight = voteCardDensity(short(ROOMY_OPTION_LIMIT + 1));
    expect(tight.fontSize).toBeLessThan(roomy.fontSize);
    // Five cards and four gaps inside the 1920px stage less its 72px margins either side.
    expect(5 * tight.width + 4 * tight.gap).toBeLessThanOrEqual(1920 - 2 * 72);
    expect(6 * tight.width + 5 * tight.gap).toBeGreaterThan(1920 - 2 * 72);
  });

  it("never goes below the TV's 28px floor", () => {
    expect(voteCardDensity(short(20)).fontSize).toBeGreaterThanOrEqual(28);
  });
});
