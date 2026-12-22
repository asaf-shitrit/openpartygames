import { describe, expect, it } from "vitest";
import { fooledAvatarSize, revealDensity, revealLook, ROOMY_LIES, showsFinderTags, titleSize } from "./reveal-layout";

describe("revealLook", () => {
  it("keeps the TV at its 28px floor and drops to phone type sizes on a phone", () => {
    expect(revealLook(false).text).toBeGreaterThanOrEqual(28);
    expect(revealLook(true).text).toBeGreaterThanOrEqual(16);
    expect(revealLook(true).doodle).toBeLessThan(revealLook(false).doodle);
  });
});

describe("revealDensity", () => {
  it("tightens rows and drops the points rule once the table is long", () => {
    const roomy = revealDensity(ROOMY_LIES);
    const tight = revealDensity(ROOMY_LIES + 1);
    expect(roomy.explains).toBe(true);
    expect(tight.explains).toBe(false);
    expect(tight.rowHeight).toBeLessThan(roomy.rowHeight);
    expect(tight.lieText).toBeGreaterThanOrEqual(28);
  });
});

describe("titleSize", () => {
  it("shrinks a long title, but never under the TV floor", () => {
    expect(titleSize("a dog on a scooter")).toBe(44);
    expect(titleSize("a".repeat(30))).toBe(40);
    expect(titleSize("a".repeat(200))).toBeGreaterThanOrEqual(28);
  });
});

describe("people on the reveal", () => {
  it("tags a few finders and joins the names of many", () => {
    expect(showsFinderTags(3)).toBe(true);
    expect(showsFinderTags(4)).toBe(false);
  });

  it("shrinks avatars when one lie fooled most of the room", () => {
    expect(fooledAvatarSize(6)).toBeLessThan(fooledAvatarSize(4));
  });
});
