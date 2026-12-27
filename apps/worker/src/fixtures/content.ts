import type { ContentKind, GameContent } from "@opg/sdk";

/** `count` made-up items of every kind. */
export function makeContent(count: number) {
  const numbers = Array.from({ length: count }, (_, i) => i);
  return {
    "word-pairs": { kind: "word-pairs", items: numbers.map((i) => ({ crew: `crew${i}`, decoy: `decoy${i}` })) },
    facts: {
      kind: "facts",
      items: numbers.map((i) => ({
        id: `fact-${i}`,
        prompt: `Fact ${i} is ____.`,
        answer: `answer ${i}`,
        alternates: [],
        decoys: ["one lie", "two lies", "three lies"],
        source: { title: "Source", url: "https://example.org" },
      })),
    },
    superlatives: { kind: "superlatives", items: numbers.map((i) => ({ id: `s-${i}`, prompt: `do thing ${i}` })) },
    "drawing-prompts": {
      kind: "drawing-prompts",
      items: numbers.map((i) => ({ id: `d-${i}`, prompt: `a thing ${i}`, houseTitles: ["a lamp", "a tree", "a sock"] })),
    },
  } satisfies Record<ContentKind, GameContent>;
}
