// A phone that drops and rejoins by token, through the real RoomCore, in every phase of a game.
import type { SuperlativeContent } from "@opg/sdk";
import { phasesGivenBack } from "@opg/sdk/testing";
import { describe, expect, it } from "vitest";
import { mostLikelyTo } from "./index";

const CONTENT: SuperlativeContent = {
  kind: "superlatives",
  items: Array.from({ length: 40 }, (_, i) => ({ id: `item-${i}`, prompt: `do thing number ${i}` })),
};

describe("Most Likely To when a dropped player comes back", () => {
  it.each([3, 8])("gives every phase its original deadline back, with %i players", (players) => {
    const phases = phasesGivenBack({ game: mostLikelyTo, content: CONTENT, players, seed: 21 });
    expect(phases).toEqual(["vote"]);
  });
});
