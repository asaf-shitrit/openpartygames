import { describe, expect, it } from "vitest";
import { en } from "@opg/i18n";
import type { SketchLinkView } from "../state";
import { chainKeepsake } from "./keepsake";

const PLAYERS = [
  { id: "maya", name: "Maya", avatar: null, connected: true, isVip: true, crowns: 0, waitingForNextGame: false },
];
const DOODLE = { v: 1 as const, s: [] };
const LINKS: SketchLinkView[] = [
  { id: "c0s0", kind: "words", authorId: "maya", text: "a pig", doodle: null },
  { id: "c0s1", kind: "drawing", authorId: "left", text: null, doodle: DOODLE },
  { id: "c0s2", kind: "words", authorId: "maya", text: "a dog", doodle: null },
];

describe("chainKeepsake", () => {
  it("sets every link under its author, with an arrow between each two and none before the first", () => {
    const picture = chainKeepsake({ links: LINKS, ownerId: "maya", players: PLAYERS, t: en, dir: "ltr" });
    expect(picture.blocks).toEqual([
      { kind: "heading", text: "Maya's chain" },
      { kind: "note", text: "Maya's words" },
      { kind: "words", text: "a pig" },
      { kind: "arrow" },
      { kind: "note", text: `${en.common.someone}'s drawing` },
      { kind: "drawing", doodle: DOODLE, size: 620 },
      { kind: "arrow" },
      { kind: "note", text: "Maya's words" },
      { kind: "words", text: "a dog" },
    ]);
    expect(picture.gameName).toBe(en.sketchPhone.title);
  });

  it("still names a chain nobody owns any more", () => {
    const picture = chainKeepsake({ links: [], ownerId: null, players: PLAYERS, t: en, dir: "ltr" });
    expect(picture.blocks).toEqual([{ kind: "heading", text: `${en.common.someone}'s chain` }]);
  });
});
