// Made-up packs for the safety suite, one maker per content kind, so a game needs none of its own.
// Every string is unique and as long as scripts/pack-rules.mjs lets a pack ship.
import type { ContentKind, ContentOf, GameContent } from "../types";

/** `label` and `index`, padded with filler to exactly `length` characters. */
function text(label: string, index: number, length: number): string {
  return `${label} ${index} `.padEnd(length, "abcdefghij klmnopqrs ").slice(0, length - 1).concat("z");
}

function list(count: number, make: (index: number) => string): string[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

type Maker<K extends ContentKind> = (count: number) => ContentOf<K>;

const MAKERS = {
  "word-pairs": (count) => ({
    kind: "word-pairs",
    items: Array.from({ length: count }, (_, i) => ({ crew: text("crew", i, 24), decoy: text("decoy", i, 24) })),
  }),
  facts: (count) => ({
    kind: "facts",
    items: Array.from({ length: count }, (_, i) => ({
      id: `fact-${i}`,
      prompt: `${text("prompt", i, 150)} ____`,
      answer: text("answer", i, 40),
      alternates: list(3, (n) => text(`alternate ${n}`, i, 40)),
      decoys: list(4, (n) => text(`decoy ${n}`, i, 40)),
      source: { title: text("source", i, 60), url: `https://example.org/${i}` },
    })),
  }),
  superlatives: (count) => ({
    kind: "superlatives",
    items: Array.from({ length: count }, (_, i) => ({ id: `superlative-${i}`, prompt: text("do thing", i, 80) })),
  }),
  "drawing-prompts": (count) => ({
    kind: "drawing-prompts",
    items: Array.from({ length: count }, (_, i) => ({
      id: `drawing-${i}`,
      prompt: text("drawing", i, 60),
      houseTitles: list(5, (n) => text(`house ${n}`, i, 60)),
    })),
  }),
} satisfies { [K in ContentKind]: Maker<K> };

/** `count` made-up items of one kind. A new content kind fails typecheck until it has a maker. */
export function sampleContent(kind: ContentKind, count: number): GameContent {
  return MAKERS[kind](count);
}
