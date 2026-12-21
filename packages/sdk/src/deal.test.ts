import { describe, expect, it } from "vitest";
import { contentItemId, filterContent } from "./content";
import { dealPool, usedAfterDeal } from "./deal";
import { createRng } from "./rng";
import type { GameContent } from "./types";

const PROMPTS: GameContent = {
  kind: "superlatives",
  items: ["a", "b", "c", "d", "e"].map((id) => ({ id, prompt: `do ${id}` })),
};

function idsOf(content: GameContent): string[] {
  const items: readonly GameContent["items"][number][] = content.items;
  return items.map(contentItemId);
}

describe("dealPool", () => {
  it("hands over everything, in order and without touching the rng, when nothing was played", () => {
    const rng = createRng(1);
    const before = rng.state();
    expect(dealPool(PROMPTS, [], 2, rng)).toEqual({ content: PROMPTS, recycled: false });
    expect(rng.state()).toBe(before);
  });

  it("hands over only unplayed items, without touching the rng, while exactly enough are left", () => {
    const rng = createRng(1);
    const before = rng.state();
    const pool = dealPool(PROMPTS, ["a", "c", "e"], 2, rng);
    expect(idsOf(pool.content)).toEqual(["b", "d"]);
    expect(pool.recycled).toBe(false);
    expect(rng.state()).toBe(before);
  });

  it("keeps every unplayed item and adds only as many played ones as are missing", () => {
    for (let seed = 0; seed < 20; seed++) {
      const pool = dealPool(PROMPTS, ["a", "b", "c", "d"], 3, createRng(seed));
      expect(idsOf(pool.content)).toHaveLength(3);
      expect(idsOf(pool.content)).toContain("e");
      expect(pool.recycled).toBe(true);
    }
  });

  it("hands over the whole pack when it is smaller than the game needs", () => {
    expect(idsOf(dealPool(PROMPTS, ["a"], 9, createRng(1)).content)).toEqual(idsOf(PROMPTS));
  });

  it("is not a recycled deal when a small pack has no played item to give back", () => {
    expect(dealPool(PROMPTS, ["elsewhere"], 9, createRng(1)).recycled).toBe(false);
  });
});

describe("usedAfterDeal", () => {
  it("adds the dealt ids once each", () => {
    expect(usedAfterDeal(["a", "b"], ["b", "c", "c"], false)).toEqual(["a", "b", "c"]);
  });

  it("starts over from the dealt ids after a recycled deal", () => {
    expect(usedAfterDeal(["a", "b"], ["b", "c"], true)).toEqual(["b", "c"]);
  });
});

describe("filterContent", () => {
  const drawing = { id: "x", prompt: "a cat", houseTitles: [] };
  const fact = { id: "x", prompt: "____", answer: "y", alternates: [], decoys: [], source: { title: "", url: "" } };
  const contents: GameContent[] = [
    { kind: "word-pairs", items: [{ crew: "x", decoy: "y" }, { crew: "z", decoy: "y" }] },
    { kind: "facts", items: [fact, { ...fact, id: "z" }] },
    { kind: "superlatives", items: [{ id: "x", prompt: "p" }, { id: "z", prompt: "q" }] },
    { kind: "drawing-prompts", items: [drawing, { ...drawing, id: "z" }] },
  ];

  it.each(contents)("keeps the accepted $kind items, by the id a room remembers", (content) => {
    const kept = filterContent(content, (item) => contentItemId(item) === "x");
    expect(kept).toEqual({ kind: content.kind, items: [content.items[0]] });
  });
});
