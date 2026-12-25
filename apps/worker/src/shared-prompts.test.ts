// Doodle Bluff and Sketch Phone deal from the same drawing prompts, so a room that plays one
// after the other must not see a prompt twice. Only the worker registers both games.
import { describe, expect, it } from "vitest";
import { createRoom, type Caller, type GameContent, type RoomCore } from "@opg/sdk";
import { startIdOf } from "@opg/sdk/testing";
import { GAMES } from "./games";

const HOST_TOKEN = "host-secret";
/** Three players: Doodle Bluff deals two prompts each, Sketch Phone offers three each. */
const NEEDED = { "doodle-bluff": 6, "sketch-phone": 9 };

const CONTENT: GameContent = {
  kind: "drawing-prompts",
  items: Array.from({ length: NEEDED["doodle-bluff"] + NEEDED["sketch-phone"] }, (_, i) => ({
    id: `prompt-${i}`,
    prompt: `drawing number ${i}.`,
    houseTitles: [`house ${i}`],
  })),
};

/** The prompts the running game dealt, found by their text anywhere in its state. */
function promptsDealt(room: RoomCore): string[] {
  const state = JSON.stringify(JSON.parse(room.snapshot().data).game.state);
  return CONTENT.kind === "drawing-prompts"
    ? CONTENT.items.map((item) => item.prompt).filter((prompt) => state.includes(prompt))
    : [];
}

function openRoom() {
  let seq = 0;
  const room = createRoom({
    code: "BCDF",
    hostToken: HOST_TOKEN,
    games: GAMES,
    seed: 3,
    now: 0,
    newToken: () => `t${(seq += 1)}`,
  });
  room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
  const meta = { id: "doodles", name: "Doodles", kind: CONTENT.kind, itemCount: CONTENT.items.length };
  room.setPackCatalog([{ ...meta, rating: "family", language: "en" }], 0);
  for (const name of ["Maya", "Leo", "Nia"]) room.handle({ kind: "anonymous" }, { t: "join", name }, 0);
  const vip: Caller = { kind: "player", playerId: room.playerIds()[0] ?? "" };
  return { room, vip };
}

describe("two games on one kind of content", () => {
  it.each([
    ["doodle-bluff", "sketch-phone"] as const,
    ["sketch-phone", "doodle-bluff"] as const,
  ])("plays %s then %s without repeating a prompt", (...gameIds) => {
    const { room, vip } = openRoom();
    const dealt = gameIds.map((gameId) => {
      room.handle(vip, { t: "pick-game", gameId }, 0);
      const { effects } = room.handle(vip, { t: "start-game" }, 0);
      room.beginGame(CONTENT, 0, startIdOf(effects));
      const prompts = promptsDealt(room);
      expect(prompts).toHaveLength(NEEDED[gameId]);
      room.handle(vip, { t: "end-game" }, 0);
      return prompts;
    });
    // Together the two games use the pack up exactly.
    expect(new Set(dealt.flat()).size).toBe(CONTENT.items.length);
  });
});
