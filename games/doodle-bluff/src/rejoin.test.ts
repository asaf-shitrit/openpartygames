// A phone that drops and rejoins by token, through the real RoomCore, in every phase of a game.
import type { DrawingPromptContent } from "@opg/sdk";
import { phasesGivenBack } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { doodleBluff } from "./index";

const CONTENT: DrawingPromptContent = {
  kind: "drawing-prompts",
  items: Array.from({ length: 40 }, (_, i) => ({
    id: `item-${i}`,
    prompt: `drawing number ${i}`,
    houseTitles: [`house ${i} a`, `house ${i} b`, `house ${i} c`, `house ${i} d`],
  })),
};

describe("Doodle Bluff when a dropped player comes back", () => {
  it.each([3, 8])("gives every phase its original deadline back, with %i players", (players) => {
    const phases = phasesGivenBack({ game: doodleBluff, content: CONTENT, players, seed: 21 });
    expect(phases).toEqual(["draw", "title", "vote"]);
  });
});
