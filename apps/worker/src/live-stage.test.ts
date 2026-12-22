// What someone who joined mid-game is sent, for every game the worker serves, on every view of a
// whole bot game: during a reveal the TV's own view, word for word, and nothing at any other time.
import { describe, expect, it } from "vitest";
import type { PlayerId } from "@opg/protocol";
import { createRng, createRoom, type AnyGame, type ContentKind, type GameContent, type RoomCore } from "@opg/sdk";
import { GAMES } from "./games";

const HOST_TOKEN = "host-secret";
const PLAYERS = ["Maya", "Leo", "Nia", "Dov"];
const MAX_STEPS = 2000;

const numbers = Array.from({ length: 40 }, (_, i) => i);

const CONTENT = {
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

function join(room: RoomCore, name: string): PlayerId {
  room.handle({ kind: "anonymous" }, { t: "join", name }, 0);
  const id = room.playerIds().at(-1);
  if (id === undefined) throw new Error(`${name} could not join`);
  return id;
}

interface LiveGame {
  room: RoomCore;
  playerIds: PlayerId[];
  joiner: PlayerId;
}

/** A game in progress with one more person in the room than in the game. */
function openGame(game: AnyGame, sharedScreen: boolean): LiveGame {
  let seq = 0;
  const content = CONTENT[game.contentKind];
  const room = createRoom({
    code: "BCDF",
    hostToken: HOST_TOKEN,
    // The one TV-only game is let into a room without a TV here, so all five are checked in both.
    games: [{ ...game, noTv: true }],
    seed: 11,
    now: 0,
    newToken: () => `t${(seq += 1)}`,
    sharedScreen,
  });
  if (sharedScreen) room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
  room.setPackCatalog(
    [{ id: "pack", name: "Pack", kind: content.kind, rating: "family", language: "en", itemCount: content.items.length }],
    0,
  );
  const playerIds = PLAYERS.map((name) => join(room, name));
  room.handle({ kind: "player", playerId: playerIds[0] ?? "" }, { t: "start-game" }, 0);
  room.beginGame(content, 0);
  return { room, playerIds, joiner: join(room, "Late") };
}

/** Plays the whole game with bots, calling `look` before every move. */
function play(game: AnyGame, live: LiveGame, look: (now: number) => void): void {
  const { room, playerIds } = live;
  const rng = createRng(5);
  let now = 0;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (room.hostView(now).phase !== "in-game") return;
    look(now);
    const acted = playerIds.some((playerId) => {
      const action = game.bot(room.playerView(playerId, now).game?.view, rng);
      if (action === null) return false;
      room.handle({ kind: "player", playerId }, { t: "game-action", action }, now);
      return true;
    });
    if (acted) continue;
    now = room.nextDeadline() ?? now;
    room.tick(now);
  }
  throw new Error(`${game.id} never finished`);
}

const CASES = GAMES.flatMap((game) => [
  { id: game.id, game, sharedScreen: true },
  { id: game.id, game, sharedScreen: false },
]);

describe("a player who joined mid-game", () => {
  it.each(CASES)("is sent only what the TV shows, only in a reveal: $id (sharedScreen: $sharedScreen)", ({ game, sharedScreen }) => {
    const live = openGame(game, sharedScreen);
    const { room, joiner } = live;
    let reveals = 0;
    let secretPhases = 0;
    play(game, live, (now) => {
      const mine = room.playerView(joiner, now);
      const tv = room.hostView(now);
      const reactive = tv.game?.canReact === true;
      expect(room.canReact(joiner)).toBe(reactive);
      // The whole frame, so a field added to the player view later is held to this too.
      expect(mine).toEqual({
        ...tv,
        role: "player",
        you: joiner,
        game: { ...tv.game, view: null, stage: reactive ? tv.game?.view : null },
      });
      if (reactive) reveals += 1;
      else secretPhases += 1;
    });
    expect(reveals).toBeGreaterThan(0);
    expect(secretPhases).toBeGreaterThan(0);
  });

  it.each(GAMES)("leaves the players' own phones as they were on a shared screen: $id", (game) => {
    const live = openGame(game, true);
    const stages = new Set<string>();
    play(game, live, (now) => {
      for (const id of live.playerIds) stages.add(JSON.stringify(live.room.playerView(id, now).game?.stage));
    });
    expect([...stages]).toEqual(["null"]);
  });
});
