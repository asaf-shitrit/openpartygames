import { describe, expect, it } from "vitest";
import {
  ANSWER_MAX,
  ANSWER_MIN,
  answerSize,
  answerWidth,
  BODY_ADVANCE,
  finderAvatarSize,
  fooledAvatarSize,
  FINDER_TAG_LIMIT,
  ROOMY_ROW_LIMIT,
  showsFinderTags,
  showsFooledNames,
  tableDensity,
} from "./reveal-layout";

/** The longest answer any real-or-nah pack ships, held there by scripts/content-stress.test.ts. */
const LONGEST_PACK_ANSWER = "laser pointer";
const LONGEST_LIE = "a".repeat(40);

function rowsOf(count: number, text: string, author = "Dov") {
  return Array.from({ length: count }, () => ({ text, author }));
}

/** The narrowest card the answer is ever drawn in: the one a full table leaves room for. */
const ANSWER_WIDTH = answerWidth(tableDensity(rowsOf(8, LONGEST_LIE)).card);

describe("answerSize", () => {
  it("draws a short answer at the design's size", () => {
    expect(answerSize("emus", ANSWER_WIDTH)).toBe(ANSWER_MAX);
  });

  it("shrinks the longest answer any pack ships until it fits the card on one line", () => {
    const size = answerSize(LONGEST_PACK_ANSWER, ANSWER_WIDTH);
    expect(size).toBeLessThan(ANSWER_MAX);
    // Above the floor, so the fit is the estimate's doing and not the clamp's: a card narrow
    // enough to push this answer down to ANSWER_MIN would overflow instead of shrinking.
    expect(size).toBeGreaterThan(ANSWER_MIN);
    // The whole string across, not just its longest word.
    expect(size * LONGEST_PACK_ANSWER.length * BODY_ADVANCE).toBeLessThanOrEqual(ANSWER_WIDTH);
  });

  it("never goes below the floor, however long the answer", () => {
    expect(answerSize("a".repeat(200), ANSWER_WIDTH)).toBe(ANSWER_MIN);
  });

  it("counts an emoji as one character rather than its code points", () => {
    // One grapheme built from five code points: sizing by code points would shrink a single
    // glyph towards the floor.
    expect(answerSize("\u{1F469}\u200D\u{1F469}\u200D\u{1F467}", ANSWER_WIDTH)).toBe(ANSWER_MAX);
  });

  it("falls back to the design size for an empty answer", () => {
    expect(answerSize("", ANSWER_WIDTH)).toBe(ANSWER_MAX);
  });
});

describe("tableDensity", () => {
  it("draws a table of short lies at the design's sizes, beside the wide card", () => {
    const density = tableDensity(rowsOf(3, "rabbits"));
    expect(density.fontSize).toBe(36);
    expect(density.card.width).toBe(640);
  });

  it("takes width from the truth card for a long lie or a long author name", () => {
    for (const rows of [rowsOf(3, LONGEST_LIE), rowsOf(3, "rabbits", "Wilhelmina B")]) {
      expect(tableDensity(rows).card.width).toBe(480);
    }
  });

  it("gives up the design's sizes once too many lies wrap to a second line", () => {
    const wrapping = "a swarm of locusts";
    const mixed = [...rowsOf(4, "rabbits"), ...rowsOf(2, wrapping)];
    expect(tableDensity(mixed).fontSize).toBe(36);
    expect(tableDensity(rowsOf(6, wrapping)).fontSize).toBeLessThan(36);
  });

  it("tightens past the roomy limit so eight rows still fit the stage", () => {
    const tight = tableDensity(rowsOf(ROOMY_ROW_LIMIT + 1, LONGEST_LIE));
    const roomy = tableDensity(rowsOf(ROOMY_ROW_LIMIT, LONGEST_LIE));
    expect(tight.minHeight).toBeLessThan(roomy.minHeight);
    expect(tight.paddingY).toBeLessThan(roomy.paddingY);
    expect(tight.rowGap).toBeLessThan(roomy.rowGap);
  });

  it("never drops a lie below the 28px TV floor, at any row count", () => {
    for (let rows = 1; rows <= 8; rows += 1) {
      expect(tableDensity(rowsOf(rows, LONGEST_LIE)).fontSize).toBeGreaterThanOrEqual(28);
      expect(tableDensity(rowsOf(rows, "emus")).fontSize).toBeGreaterThanOrEqual(28);
    }
  });
});

describe("showsFooledNames", () => {
  it("names one or two victims while they fit the column", () => {
    expect(showsFooledNames(["Sam", "Noa"])).toBe(true);
    expect(showsFooledNames(["Priya"])).toBe(true);
  });

  it("falls back to avatars alone for a crowd or a long name", () => {
    expect(showsFooledNames(["Sam", "Noa", "Leo"])).toBe(false);
    expect(showsFooledNames(["Wilhelmina B"])).toBe(false);
  });
});

describe("finderAvatarSize", () => {
  it("draws a pair large and a crowd small", () => {
    expect(finderAvatarSize(2)).toBeGreaterThan(finderAvatarSize(FINDER_TAG_LIMIT));
  });
});

describe("fooledAvatarSize", () => {
  it("keeps a handful of avatars at full size", () => {
    expect(fooledAvatarSize(1)).toBe(fooledAvatarSize(4));
  });

  it("shrinks once there are more than a column's worth", () => {
    // Seven is the most one lie can take: everyone in a full room but its own author.
    expect(fooledAvatarSize(7)).toBeLessThan(fooledAvatarSize(4));
  });
});

describe("showsFinderTags", () => {
  it("keeps avatar tags while a handful of players found the truth", () => {
    expect(showsFinderTags(1)).toBe(true);
    expect(showsFinderTags(FINDER_TAG_LIMIT)).toBe(true);
  });

  it("drops to a joined list once a full room finds it", () => {
    expect(showsFinderTags(FINDER_TAG_LIMIT + 1)).toBe(false);
    expect(showsFinderTags(8)).toBe(false);
  });
});
