// Back-to-back games in one room, through the real RoomCore: no prompt comes round twice while
// the packs still hold enough unplayed ones, and what a game reports as used never leaves the server.
import { describe, expect, it } from "vitest";
import type { DrawingPromptContent } from "@opg/sdk";
import { startGamesInARow, viewsOfPlaythrough } from "@opg/sdk/testing";
import { sketchPhone } from "./index";
import type { SketchState } from "./state";

function contentOf(count: number): DrawingPromptContent {
  return {
    kind: "drawing-prompts",
    items: Array.from({ length: count }, (_, i) => ({
      id: `item-id-${i}`,
      prompt: `drawing number ${i}`,
      houseTitles: [`house ${i} a`, `house ${i} b`, `house ${i} c`, `house ${i} d`],
    })),
  };
}

function itemsNeeded(players: number): number {
  return sketchPhone.itemsNeeded?.(players) ?? 0;
}

/** Read off what the players are actually shown, not off the ids the game reports. */
function dealtIds(state: SketchState): string[] {
  return state.playerIds.flatMap((id) =>
    (state.suggestions[id] ?? []).map((prompt) => prompt.replace("drawing number ", "item-id-")),
  );
}

describe("sketch phone games played in the same room", () => {
  it.each([3, 5, 8])("deals every prompt once before any comes back, with %i players", (players) => {
    const needed = itemsNeeded(players);
    const content = contentOf(needed * 3);
    const states = startGamesInARow({ game: sketchPhone, content, players, seed: 11, games: 4 });

    const [first, second, third, fourth] = states.map(dealtIds);
    // Three games use the pack up exactly, so no item repeated and none was left out.
    expect([first, second, third].map((ids) => ids?.length)).toEqual([needed, needed, needed]);
    expect(new Set([first, second, third].flat()).size).toBe(needed * 3);
    // With nothing unplayed left, the fourth still gets a full deal.
    expect(new Set(fourth).size).toBe(needed);
  });

  it("deals the unplayed leftovers first when they no longer fill a game", () => {
    const needed = itemsNeeded(4);
    const content = contentOf(needed * 2 - 1);
    const states = startGamesInARow({ game: sketchPhone, content, players: 4, seed: 12, games: 2 });

    const [first, second] = states.map(dealtIds);
    expect(second).toHaveLength(needed);
    expect(new Set([first, second].flat()).size).toBe(needed * 2 - 1);
  });

  it("reports exactly the ids it dealt", () => {
    const [state] = startGamesInARow({ game: sketchPhone, content: contentOf(60), players: 5, seed: 13, games: 1 });
    if (state === undefined) throw new Error("no game started");
    expect(sketchPhone.usedContentIds?.(state)).toEqual(dealtIds(state));
  });

  it("never puts an item id in a view", () => {
    const views = viewsOfPlaythrough({ game: sketchPhone, content: contentOf(60), players: 4, seed: 14, maxSteps: 6000 });
    expect(views.length).toBeGreaterThan(0);
    expect(views.filter((view) => view.includes("item-id-"))).toEqual([]);
  });

  it("reports nothing for a game saved before it kept its ids", () => {
    const [state] = startGamesInARow({ game: sketchPhone, content: contentOf(60), players: 4, seed: 15, games: 1 });
    if (state === undefined) throw new Error("no game started");
    expect(sketchPhone.usedContentIds?.({ ...state, suggestionIds: undefined })).toEqual([]);
  });
});
