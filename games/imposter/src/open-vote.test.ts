// Who may end the table talk, through the real RoomCore: the room names the VIP, not the phone.
import { describe, expect, it } from "vitest";
import type { PlayerId } from "@opg/protocol";
import { createRoom } from "@opg/sdk";
import { startIdOf } from "@opg/sdk/testing";
import type { RoomCore, WordPairContent } from "@opg/sdk";
import { imposter } from "./index";
import { DISCUSS_MS, imposterPlayerViewSchema } from "./state";
import type { ImposterAction, ImposterPlayerView } from "./state";

const CONTENT: WordPairContent = {
  kind: "word-pairs",
  items: Array.from({ length: 6 }, (_, i) => ({ crew: `crew-${i}`, decoy: `decoy-${i}` })),
};
/** RoomCore's VIP_GRACE_MS: how long a VIP who dropped keeps the crown. */
const VIP_HANDOVER_MS = 60_000;

function viewOf(room: RoomCore, id: PlayerId, now: number): ImposterPlayerView {
  return imposterPlayerViewSchema.parse(room.playerView(id, now).game?.view);
}

function act(room: RoomCore, id: PlayerId, action: ImposterAction, now: number): void {
  room.handle({ kind: "player", playerId: id }, { t: "game-action", action }, now);
}

/** A no-TV room of three, played up to the table talk. */
function roomInDiscuss() {
  let tokens = 0;
  const room = createRoom({
    code: "BCDF",
    hostToken: "host",
    games: [imposter],
    seed: 7,
    now: 0,
    newToken: () => `tok-${tokens++}`,
    sharedScreen: false,
  });
  room.setPackCatalog(
    [{ id: "p", name: "Pack", kind: "word-pairs", rating: "family", language: "en", itemCount: 6 }],
    0,
  );
  for (const name of ["Ava", "Ben", "Cleo"]) {
    room.handle({ kind: "anonymous" }, { t: "join", name }, 0);
  }
  const [vip, second, third] = room.playerIds();
  if (vip === undefined || second === undefined || third === undefined) {
    throw new Error("expected three players");
  }
  const caller = { kind: "player" as const, playerId: vip };
  room.handle(caller, { t: "pick-game", gameId: imposter.id }, 0);
  const { effects } = room.handle(caller, { t: "start-game" }, 0);
  room.beginGame(CONTENT, 0, startIdOf(effects));
  const now = room.nextDeadline() ?? 0;
  room.tick(now); // word-check -> clues
  for (let turns = 0; viewOf(room, vip, now).phase === "clues"; turns += 1) {
    if (turns > 6) throw new Error("three players at two laps take six turns");
    act(room, viewOf(room, vip, now).currentSpeakerId ?? "", { type: "done" }, now);
  }
  expect(viewOf(room, vip, now).phase).toBe("discuss");
  return { room, vip, second, third, now };
}

describe("opening the vote in a real room", () => {
  it("takes the tap from the VIP's phone only", () => {
    const { room, vip, second, now } = roomInDiscuss();
    act(room, second, { type: "open-vote" }, now);
    expect(viewOf(room, vip, now).phase).toBe("discuss");
    act(room, vip, { type: "open-vote" }, now);
    expect(viewOf(room, vip, now).phase).toBe("vote");
  });

  it("lets the next VIP open it once the crown has moved on", () => {
    const { room, vip, second, now } = roomInDiscuss();
    room.setConnected(vip, false, now);
    const later = now + VIP_HANDOVER_MS;
    room.tick(later);
    expect(room.playerView(second, later).vipId).toBe(second);
    act(room, second, { type: "open-vote" }, later);
    expect(viewOf(room, second, later).phase).toBe("vote");
  });

  it("opens by itself at the backstop when nobody taps", () => {
    const { room, vip, third, now } = roomInDiscuss();
    room.setConnected(vip, false, now);
    room.tick(now + DISCUSS_MS - 1);
    expect(viewOf(room, third, now).phase).toBe("discuss");
    room.tick(now + DISCUSS_MS);
    expect(viewOf(room, third, now).phase).toBe("vote");
  });
});
