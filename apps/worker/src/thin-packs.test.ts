// What every game the worker serves does when its packs hold less than a full game needs: it plays
// a shorter game, or the room refuses the start and says why. What it never does is "finish" the
// moment it begins, with everyone on 0 points and a completed game in the stats.
import { describe, expect, it } from "vitest";
import { createRoom, type AnyGame, type GameContent, type RoomEffect } from "@opg/sdk";
import { startIdOf } from "@opg/sdk/testing";
import { makeContent } from "./fixtures/content";
import { GAMES } from "./games";

const HOST_TOKEN = "host-secret";

/** Starts `game` with this many players on `content`, and returns the room and what it did. */
function start(game: AnyGame, playerCount: number, content: GameContent) {
  let seq = 0;
  const room = createRoom({
    code: "BCDF",
    hostToken: HOST_TOKEN,
    games: [game],
    seed: 11,
    now: 0,
    newToken: () => `t${(seq += 1)}`,
  });
  room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
  room.setPackCatalog(
    [{ id: "pack", name: "Pack", kind: content.kind, rating: "family", language: "en", itemCount: content.items.length }],
    0,
  );
  for (let i = 0; i < playerCount; i += 1) {
    room.handle({ kind: "anonymous" }, { t: "join", name: `Player${i}` }, 0);
  }
  const { effects } = room.handle({ kind: "player", playerId: room.playerIds()[0] ?? "" }, { t: "start-game" }, 0);
  return { room, effects: room.beginGame(content, 0, startIdOf(effects)).effects };
}

function errorCodes(effects: RoomEffect[]): string[] {
  return effects.flatMap((effect) => (effect.type === "notify-error" ? [effect.code] : []));
}

/** Every table size of a game with every amount of content from one item to a full deal. */
function thinStarts(game: AnyGame) {
  const starts = [];
  for (let players = game.minPlayers; players <= game.maxPlayers; players += 1) {
    const needed = game.itemsNeeded?.(players) ?? 1;
    for (let items = 1; items <= needed; items += 1) starts.push({ players, items, needed });
  }
  return starts;
}

describe("a start with less content than a full game needs", () => {
  it.each(GAMES.map((game) => [game.id, game] as const))("never ends %s as it begins", (_id, game) => {
    for (const { players, items, needed } of thinStarts(game)) {
      const { room, effects } = start(game, players, makeContent(items)[game.contentKind]);
      const view = room.hostView(0);
      const refused = game.requiresAllItems === true && items < needed;
      expect({ players, items, phase: view.phase, result: view.lastResult, errors: errorCodes(effects) }).toEqual({
        players,
        items,
        phase: refused ? "lobby" : "in-game",
        result: null,
        errors: refused ? ["not-enough-prompts"] : [],
      });
      expect(effects.some((effect) => effect.type === "game-finished")).toBe(false);
    }
  });
});
