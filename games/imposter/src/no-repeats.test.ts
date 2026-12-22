// Back-to-back games in one room, through the real RoomCore: no prompt comes round twice while
// the packs still hold enough unplayed ones, and what a game reports as used never leaves the server.
import { describe, expect, it } from "vitest";
import type { WordPairContent } from "@opg/sdk";
import { startGamesInARow, viewsOfPlaythrough } from "@opg/sdk/testing";
import { imposter } from "./index";
import type { ImposterState } from "./state";

function contentOf(count: number): WordPairContent {
  return {
    kind: "word-pairs",
    items: Array.from({ length: count }, (_, i) => ({ crew: `crew-${i}`, decoy: `decoy-${i}` })),
  };
}

function itemsNeeded(players: number): number {
  return imposter.itemsNeeded?.(players) ?? 0;
}

/** Read off what the players are actually shown, not off the ids the game reports. */
function dealtIds(state: ImposterState): string[] {
  // Setup may have swapped the two words, so either one names the pair.
  return state.words.map((word) => word.crew.replace("decoy-", "crew-"));
}

describe("imposter games played in the same room", () => {
  it.each([3, 8])("deals every prompt once before any comes back, with %i players", (players) => {
    const needed = itemsNeeded(players);
    const content = contentOf(needed * 3);
    const states = startGamesInARow({ game: imposter, content, players, seed: 11, games: 4 });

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
    const states = startGamesInARow({ game: imposter, content, players: 4, seed: 12, games: 2 });

    const [first, second] = states.map(dealtIds);
    expect(second).toHaveLength(needed);
    expect(new Set([first, second].flat()).size).toBe(needed * 2 - 1);
  });

  it("reports exactly the ids it dealt", () => {
    const [state] = startGamesInARow({ game: imposter, content: contentOf(60), players: 5, seed: 13, games: 1 });
    if (state === undefined) throw new Error("no game started");
    expect(imposter.usedContentIds?.(state)).toEqual(dealtIds(state));
  });

  it("never shows the imposter the pair's id, which is the word the crew may be looking at", () => {
    const [state] = startGamesInARow({ game: imposter, content: contentOf(60), players: 4, seed: 14, games: 1 });
    const word = state?.words.find((each) => each.crew === each.id);
    if (state === undefined || word === undefined) throw new Error("no unswapped word was dealt");
    const onThatWord = { ...state, wordIndex: state.words.indexOf(word) };
    const view = JSON.stringify([
      imposter.playerView(onThatWord, word.imposterId, { now: 0 }),
      imposter.hostView(onThatWord, { now: 0 }),
    ]);
    expect(view).toContain(word.decoy);
    expect(view).not.toContain(word.id);
  });

  it("never puts a word's id field in a view", () => {
    const views = viewsOfPlaythrough({ game: imposter, content: contentOf(60), players: 4, seed: 14 });
    expect(views.length).toBeGreaterThan(0);
    expect(views.filter((view) => view.includes('"id":'))).toEqual([]);
  });

  it("reports nothing for words saved before they kept their ids", () => {
    const [state] = startGamesInARow({ game: imposter, content: contentOf(60), players: 4, seed: 15, games: 1 });
    if (state === undefined) throw new Error("no game started");
    const words = state.words.map(({ crew, decoy, imposterId }) => ({ crew, decoy, imposterId }));
    expect(imposter.usedContentIds?.({ ...state, words })).toEqual([]);
  });
});
