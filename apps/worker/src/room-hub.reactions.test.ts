// Reactions through the hub: who gets one, who may send one, and that none of it costs the room
// a snapshot, a storage write, an alarm or a view broadcast.
import { describe, expect, it, vi } from "vitest";
import { REACTION_COOLDOWN_MS } from "@opg/protocol";
import type { ReactionId, ServerMessage } from "@opg/protocol";
import { createRoom, type RoomCore } from "@opg/sdk";
import {
  accept,
  connectHost,
  type FakeSocket,
  type FakeStorage,
  type HubHarness,
  joinPlayer,
  makeHub,
  restartHub,
  send,
  storedRoom,
} from "./fixtures/hub";
import { GAMES } from "./games";

const MAX_WAKES = 40;

interface Game extends HubHarness {
  host: FakeSocket;
  ada: FakeSocket;
  bo: FakeSocket;
  cy: FakeSocket;
}

function phaseOf(storage: FakeStorage): string | undefined {
  return storedRoom(storage.stored)?.game?.state.phase;
}

/** Lets each deadline pass until the running Imposter game is in `phase`. */
async function runTo(harness: HubHarness, phase: string, wakes = MAX_WAKES): Promise<void> {
  if (phaseOf(harness.storage) === phase) return;
  const { alarmAt } = harness.storage;
  if (wakes === 0 || alarmAt === undefined) throw new Error(`never reached ${phase}`);
  harness.clock.advance(Math.max(0, alarmAt - harness.clock.now()) + 1);
  await harness.hub.alarm();
  await runTo(harness, phase, wakes - 1);
}

/** A game of Imposter with three players and a host screen, on its first reveal. */
async function onReveal({ sharedScreen = true } = {}): Promise<Game> {
  const harness = makeHub();
  await harness.hub.init("BCDF", "host-token", sharedScreen);
  const host = await connectHost(harness);
  const ada = await joinPlayer(harness, "Ada");
  const bo = await joinPlayer(harness, "Bo");
  const cy = await joinPlayer(harness, "Cy");
  await send(harness.hub, ada, { t: "start-game" });
  await runTo(harness, "reveal");
  const game = { ...harness, host, ada, bo, cy };
  for (const socket of [host, ada, bo, cy]) socket.clearSent();
  return game;
}

function react(harness: HubHarness, socket: FakeSocket, reaction: ReactionId = "haha") {
  return send(harness.hub, socket, { t: "react", reaction });
}

function playerIdOf(socket: FakeSocket): string {
  const caller = socket.caller();
  if (caller.kind !== "player") throw new Error("this socket has not joined");
  return caller.playerId;
}

function reactionsOn(socket: FakeSocket): ServerMessage[] {
  return socket.sent.filter((message) => message.t === "reaction");
}

/** Everything a reaction could have cost the room. */
function costs({ storage }: HubHarness) {
  return {
    writes: storage.writes,
    stored: storage.stored,
    graceUntil: storage.graceUntil,
    alarms: [...storage.alarms],
    alarmAt: storage.alarmAt,
    deletions: storage.deletions,
  };
}

describe("where a reaction goes", () => {
  it("reaches the host screen and nobody's phone when there is a TV", async () => {
    const game = await onReveal();
    await react(game, game.ada, "whoa");
    expect(game.host.sent).toEqual([{ t: "reaction", playerId: playerIdOf(game.ada), reaction: "whoa" }]);
    expect([game.ada, game.bo, game.cy].flatMap((socket) => socket.sent)).toEqual([]);
  });

  it("reaches every phone when there is no TV", async () => {
    const game = await onReveal({ sharedScreen: false });
    await react(game, game.ada);
    for (const phone of [game.ada, game.bo, game.cy]) expect(reactionsOn(phone)).toHaveLength(1);
  });

  it("does not reach a socket that has not joined", async () => {
    const game = await onReveal({ sharedScreen: false });
    const stranger = accept(game);
    await react(game, game.ada);
    expect(reactionsOn(stranger)).toEqual([]);
  });
});

describe("who may react, and when", () => {
  it("says nothing back and passes nothing on outside a reveal", async () => {
    const game = await onReveal();
    await runTo(game, "clues");
    for (const socket of [game.host, game.ada]) socket.clearSent();
    await react(game, game.ada);
    expect(game.host.sent).toEqual([]);
    expect(game.ada.sent).toEqual([]);
  });

  it("ignores a reaction from the host screen and from a socket that has not joined", async () => {
    const game = await onReveal();
    await react(game, game.host);
    await react(game, accept(game));
    expect(game.host.sent).toEqual([]);
  });

  it("ignores one sent to a room that does not exist", async () => {
    const harness = makeHub();
    const socket = accept(harness);
    await react(harness, socket);
    expect(socket.sent).toEqual([]);
  });

  it.each([true, false])("takes one from a player who joined mid-game (sharedScreen: %s)", async (sharedScreen) => {
    const game = await onReveal({ sharedScreen });
    const joiner = await joinPlayer(game, "Dee");
    game.host.clearSent();
    await react(game, joiner, "sus");
    expect(reactionsOn(sharedScreen ? game.host : game.bo)).toEqual([
      { t: "reaction", playerId: playerIdOf(joiner), reaction: "sus" },
    ]);
  });
});

describe("the cooldown", () => {
  it("passes on one reaction per player per cooldown, however many arrive", async () => {
    const game = await onReveal();
    await Promise.all(Array.from({ length: 5 }, () => react(game, game.ada)));
    expect(reactionsOn(game.host)).toHaveLength(1);
    await react(game, game.bo);
    expect(reactionsOn(game.host)).toHaveLength(2);
    game.clock.advance(REACTION_COOLDOWN_MS);
    await react(game, game.ada);
    expect(reactionsOn(game.host)).toHaveLength(3);
  });

  it("follows the player, not the socket", async () => {
    const game = await onReveal();
    const second = accept(game);
    await send(game.hub, second, { t: "join", name: "Ada", token: adaToken(game) });
    expect(playerIdOf(second)).toBe(playerIdOf(game.ada));
    game.host.clearSent();
    await react(game, game.ada);
    await react(game, second);
    expect(reactionsOn(game.host)).toHaveLength(1);
  });
});

/** Ada's token out of the saved room: `onReveal` has already cleared her welcome. */
function adaToken({ storage }: HubHarness): string {
  // The snapshot's data is the engine's JSON state; each stored player carries its token.
  const saved: { players: { name: string; token: string }[] } = JSON.parse(storage.stored?.data ?? "{}");
  const ada = saved.players.find((player) => player.name === "Ada");
  if (ada === undefined) throw new Error("Ada is not in the saved room");
  return ada.token;
}

describe("what a reaction costs the room", () => {
  it("writes nothing, sets no alarm and broadcasts no view", async () => {
    const game = await onReveal();
    const before = costs(game);
    await react(game, game.ada);
    await react(game, game.ada);
    await react(game, game.bo);
    expect(reactionsOn(game.host)).toHaveLength(2);
    expect(costs(game)).toEqual(before);
    expect(game.host.sent.every((message) => message.t === "reaction")).toBe(true);
  });

  it("never takes a snapshot", async () => {
    const game = await onReveal();
    // Every room is one engine class, so watching its prototype watches the hub's private room.
    const engine: RoomCore = Object.getPrototypeOf(
      createRoom({ code: "BCDF", hostToken: "h", games: GAMES, seed: 1, now: 0, newToken: () => "t" }),
    );
    const snapshot = vi.spyOn(engine, "snapshot");
    await react(game, game.ada);
    expect(reactionsOn(game.host)).toHaveLength(1);
    expect(snapshot).not.toHaveBeenCalled();
    // The spy does see one: an ordinary message takes one.
    await send(game.hub, game.ada, { t: "set-locked", locked: true });
    expect(snapshot).toHaveBeenCalled();
    snapshot.mockRestore();
  });

  it("costs nothing even when it is what wakes the room, and leaves the resuming to the next message", async () => {
    const before = await onReveal();
    const token = adaToken(before);
    const woken = restartHub(before);
    const host = await connectHost(woken);
    const ada = accept(woken);
    await send(woken.hub, ada, { t: "join", name: "Ada", token });
    // A second wake, this time with the sockets already attached, as after hibernation.
    const asleep = restartHub(woken);
    for (const socket of [host, ada]) {
      asleep.sockets.add(socket);
      socket.clearSent();
    }
    const untouched = costs(asleep);
    await react(asleep, ada);
    expect(reactionsOn(host)).toHaveLength(1);
    expect(costs(asleep)).toEqual(untouched);

    await send(asleep.hub, ada, { t: "set-locked", locked: true });
    expect(costs(asleep).writes).toBeGreaterThan(untouched.writes);
  });
});
