import { describe, expect, it } from "vitest";
import { directionOf, KEEPSAKE_BODY_WIDTH, KEEPSAKE_WIDTH, layoutKeepsake, wrapText } from "./keepsake-layout";
import type { KeepsakeBlock, PlacedItem, PlacedText } from "./keepsake-layout";

const FONTS = { marker: "Marker", body: "Body" };
/** Every character 30 wide, whatever the font. */
const measure = (text: string) => text.length * 30;
const DOODLE = { v: 1 as const, s: [] };

function layout(blocks: KeepsakeBlock[], direction: "ltr" | "rtl" = "ltr") {
  return layoutKeepsake({ blocks, gameName: "Game", direction }, FONTS, measure);
}

function isText(item: PlacedItem): item is PlacedText {
  return item.kind === "text";
}

const characters = (text: string) => text.length;

describe("directionOf", () => {
  it("follows the first letter, past digits and punctuation", () => {
    expect(directionOf("3 ברווזים!", "ltr")).toBe("rtl");
    expect(directionOf("“Maya” ודב", "rtl")).toBe("ltr");
  });

  it("falls back when there is no letter to go by", () => {
    expect(directionOf("123!", "rtl")).toBe("rtl");
    expect(directionOf("", "ltr")).toBe("ltr");
  });
});

describe("wrapText", () => {
  it("breaks between words", () => {
    expect(wrapText("a cat  on a skateboard", 10, characters)).toEqual(["a cat on a", "skateboard"]);
  });

  it("breaks inside a word only when it cannot fit on a line of its own", () => {
    expect(wrapText("oh WWWWWWWWWWWW no", 5, characters)).toEqual(["oh", "WWWWW", "WWWWW", "WW no"]);
  });

  it("never splits an emoji in half", () => {
    expect(wrapText("👩‍🚀👩‍🚀", 5, characters)).toEqual(["👩‍🚀", "👩‍🚀"]);
  });
});

describe("layoutKeepsake", () => {
  it("stacks blocks without overlap and ends below the footer", () => {
    const { items, height, width } = layout([
      { kind: "heading", text: "Maya's chain" },
      { kind: "note", text: "Maya's words" },
      { kind: "words", text: "a pig" },
      { kind: "arrow" },
      { kind: "drawing", doodle: DOODLE, size: 620 },
    ]);
    expect(width).toBe(KEEPSAKE_WIDTH);
    const tops = items.map((item) => item.y);
    // The card is placed before the words on it, so tops only ever go down the page.
    expect(tops.every((top, i) => i === 0 || top >= (tops[i - 1] ?? 0))).toBe(true);
    const texts = items.filter(isText);
    const footer = texts[texts.length - 1];
    expect(footer?.lines).toEqual(["Game · openpartygames.org"]);
    expect(height).toBeGreaterThan(footer?.y ?? Infinity);
  });

  it("runs players' words in their own direction and the game's in the reader's", () => {
    const texts = layout([
      { kind: "title", text: "חתול" },
      { kind: "words", text: "ברווז" },
      { kind: "note", text: "דנה's words" },
    ]).items.filter(isText);
    expect(texts.map((text) => text.direction)).toEqual(["rtl", "rtl", "ltr", "ltr"]);
  });

  it("grows a card to hold every line of its words, inside the page's margins", () => {
    const [short, long] = ["a pig", "a cat riding a skateboard while the moon watches"].map((text) =>
      layout([{ kind: "words", text }]).items.find((item) => item.kind === "card"),
    );
    if (short?.kind !== "card" || long?.kind !== "card") throw new Error("no card");
    expect(long.height).toBeGreaterThan(short.height);
    expect(long.width).toBe(KEEPSAKE_BODY_WIDTH);
    expect(long.x + long.width).toBeLessThan(KEEPSAKE_WIDTH);
  });

  it("tapes a drawing only when asked, so tape never covers the name above it", () => {
    const kinds = (taped: boolean) => layout([{ kind: "drawing", doodle: DOODLE, size: 620, taped }]).items.map((item) => item.kind);
    expect(kinds(true)).toContain("tape");
    expect(kinds(false)).not.toContain("tape");
  });
});
