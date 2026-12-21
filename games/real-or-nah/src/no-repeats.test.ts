// Back-to-back games in one room, through the real RoomCore: no prompt comes round twice while
// the packs still hold enough unplayed ones, and what a game reports as used never leaves the server.
import { describe, expect, it } from "vitest";
import type { FactContent } from "@opg/sdk";
import { startGamesInARow, viewsOfPlaythrough } from "@opg/sdk/testing";
import { realOrNah } from "./index";
import type { RonState } from "./types";

function contentOf(count: number): FactContent {
  return {
    kind: "facts",
    items: Array.from({ length: count }, (_, i) => ({
      id: `item-id-${i}`,
      prompt: `Fact number ${i} is ____.`,
      answer: `answer ${i}`,
      alternates: [],
      decoys: [`decoy ${i} a`, `decoy ${i} b`, `decoy ${i} c`],
      source: { title: "Source", url: "https://example.com" },
    })),
  };
}

function itemsNeeded(players: number): number {
  return realOrNah.itemsNeeded?.(players) ?? 0;
}

/** Read off what the players are actually shown, not off the ids the game reports. */
function dealtIds(state: RonState): string[] {
  return state.facts.map((fact) => fact.prompt.replace(/^Fact number (\d+) is ____\.$/, "item-id-$1"));
}

describe("real or nah games played in the same room", () => {
  it.each([3, 8])("deals every prompt once before any comes back, with %i players", (players) => {
    const needed = itemsNeeded(players);
    const content = contentOf(needed * 3);
    const states = startGamesInARow({ game: realOrNah, content, players, seed: 11, games: 4 });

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
    const states = startGamesInARow({ game: realOrNah, content, players: 4, seed: 12, games: 2 });

    const [first, second] = states.map(dealtIds);
    expect(second).toHaveLength(needed);
    expect(new Set([first, second].flat()).size).toBe(needed * 2 - 1);
  });

  it("reports exactly the ids it dealt", () => {
    const [state] = startGamesInARow({ game: realOrNah, content: contentOf(60), players: 5, seed: 13, games: 1 });
    if (state === undefined) throw new Error("no game started");
    expect(realOrNah.usedContentIds?.(state)).toEqual(dealtIds(state));
  });

  it("never puts an item id in a view", () => {
    const views = viewsOfPlaythrough({ game: realOrNah, content: contentOf(60), players: 4, seed: 14, maxSteps: 6000 });
    expect(views.length).toBeGreaterThan(0);
    expect(views.filter((view) => view.includes("item-id-"))).toEqual([]);
  });
});
