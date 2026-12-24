// A phone that drops and rejoins by token, through the real RoomCore, in every phase of a game.
import type { FactContent } from "@opg/sdk";
import { phasesGivenBack } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { realOrNah } from "./index";

const CONTENT: FactContent = {
  kind: "facts",
  items: Array.from({ length: 40 }, (_, i) => ({
    id: `item-${i}`,
    prompt: `Fact number ${i} is ____.`,
    answer: `answer ${i}`,
    alternates: [],
    decoys: [`decoy ${i} a`, `decoy ${i} b`, `decoy ${i} c`],
    source: { title: "Source", url: "https://example.com" },
  })),
};

describe("Real or Nah when a dropped player comes back", () => {
  it.each([3, 8])("gives every phase its original deadline back, with %i players", (players) => {
    const phases = phasesGivenBack({ game: realOrNah, content: CONTENT, players, seed: 21 });
    expect(phases).toEqual(["write", "vote"]);
  });
});
