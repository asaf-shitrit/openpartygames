// How many sockets a room will carry, and what one player can spend through several of them.
import { afterEach, describe, expect, it, vi } from "vitest";
import { imposter } from "@opg/game-imposter";
import { MAX_PLAYERS } from "@opg/protocol";
import {
  accept,
  connectedIn,
  connectHost,
  disconnect,
  joinPlayer,
  makeHub,
  send,
  wakeHub,
  welcomedPlayerId,
  welcomedToken,
  type FakeSocket,
  type HubHarness,
} from "./fixtures/hub";
import { BURST } from "./message-budget";
import { CROWDED, MAX_SOCKETS_PER_ROOM, MAX_SOCKETS_PER_SEAT } from "./socket-limits";

interface Lobby extends HubHarness {
  host: FakeSocket;
  ada: FakeSocket;
  bo: FakeSocket;
  cy: FakeSocket;
}

async function makeLobby(): Promise<Lobby> {
  const harness = makeHub();
  await harness.hub.init("BCDF", "host-token");
  const host = await connectHost(harness);
  const ada = await joinPlayer(harness, "Ada");
  const bo = await joinPlayer(harness, "Bo");
  const cy = await joinPlayer(harness, "Cy");
  return { ...harness, host, ada, bo, cy };
}

/** Another socket for the player behind `first`, opened a second later. */
async function reopen(harness: HubHarness, first: FakeSocket): Promise<FakeSocket> {
  harness.clock.advance(1_000);
  const socket = accept(harness);
  const token = welcomedToken(first) ?? "";
  await send(harness.hub, socket, { t: "join", name: "", token });
  return socket;
}

/** `count` more sockets for one player, oldest first. */
async function reopenMany(
  harness: HubHarness,
  first: FakeSocket,
  count: number,
): Promise<FakeSocket[]> {
  const opened: FakeSocket[] = [];
  await Array.from({ length: count }).reduce(async (previous) => {
    await previous;
    opened.push(await reopen(harness, first));
  }, Promise.resolve());
  return opened;
}

const CROWDED_OUT = { code: 1000, reason: CROWDED };

function closedOf(sockets: FakeSocket[]) {
  return sockets.map((socket) => socket.closed);
}

/** Sends `count` avatar changes, taking turns over `sockets`: every one that lands is a write. */
async function floodThrough(
  harness: HubHarness,
  sockets: FakeSocket[],
  count: number,
): Promise<void> {
  await Array.from({ length: count }).reduce(async (previous, _unused, index) => {
    await previous;
    const socket = sockets[index % sockets.length];
    if (!socket) throw new Error("nothing to send through");
    const avatar = index % 2 === 0 ? "robot" : "mushroom";
    await send(harness.hub, socket, { t: "set-avatar", avatar });
  }, Promise.resolve());
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sockets per player", () => {
  it("leaves a second tab and a phone reconnecting on both alone", async () => {
    const lobby = await makeLobby();

    const more = await reopenMany(lobby, lobby.ada, MAX_SOCKETS_PER_SEAT - 1);

    expect(closedOf([lobby.ada, ...more])).toEqual([null, null, null, null]);
  });

  it("closes the oldest for the newest, and the player stays connected", async () => {
    const lobby = await makeLobby();
    const adaId = welcomedPlayerId(lobby.ada) ?? "";

    const more = await reopenMany(lobby, lobby.ada, MAX_SOCKETS_PER_SEAT);

    expect(lobby.ada.closed).toEqual(CROWDED_OUT);
    expect(closedOf(more)).toEqual([null, null, null, null]);
    expect(more.at(-1)?.lastPlayerView()?.you).toBe(adaId);
    await lobby.hub.close(lobby.ada);
    expect(connectedIn(lobby.host.lastHostView(), adaId)).toBe(true);
    expect(closedOf([lobby.host, lobby.bo, lobby.cy])).toEqual([null, null, null]);
  });

  it("holds shared screens to the same limit", async () => {
    const lobby = await makeLobby();
    const more = await Promise.all(
      Array.from({ length: MAX_SOCKETS_PER_SEAT }, () => {
        lobby.clock.advance(1_000);
        return connectHost(lobby);
      }),
    );

    expect(lobby.host.closed).toEqual(CROWDED_OUT);
    expect(closedOf(more)).toEqual([null, null, null, null]);
  });

  it("never closes the socket that is joining, however long it has been open", async () => {
    const lobby = await makeLobby();
    const waiting = accept(lobby);
    const more = await reopenMany(lobby, lobby.ada, MAX_SOCKETS_PER_SEAT - 1);

    const token = welcomedToken(lobby.ada) ?? "";
    await send(lobby.hub, waiting, { t: "join", name: "", token });

    expect(waiting.closed).toBeNull();
    expect(lobby.ada.closed).toEqual(CROWDED_OUT);
    expect(closedOf(more)).toEqual([null, null, null]);
  });

  it("still knows which socket is oldest after hibernation", async () => {
    const lobby = await makeLobby();
    const more = await reopenMany(lobby, lobby.ada, MAX_SOCKETS_PER_SEAT - 1);
    lobby.sockets.held.reverse();
    const woken = wakeHub(lobby);

    await reopen(woken, lobby.ada);

    expect(lobby.ada.closed).toEqual(CROWDED_OUT);
    expect(closedOf(more)).toEqual([null, null, null]);
  });
});

describe("a client that ignores being closed", () => {
  it("cannot act through the closed socket, or keep the player connected with it", async () => {
    const lobby = await makeLobby();
    const adaId = welcomedPlayerId(lobby.ada) ?? "";
    lobby.sockets.clientsAnswerClose = false;
    const more = await reopenMany(lobby, lobby.ada, MAX_SOCKETS_PER_SEAT + 1);
    expect(closedOf([lobby.ada, ...more])).toEqual([
      CROWDED_OUT, CROWDED_OUT, null, null, null, null,
    ]);
    const before = lobby.storage.writes;
    lobby.ada.clearSent();

    await send(lobby.hub, lobby.ada, { t: "set-avatar", avatar: "robot" });
    await send(lobby.hub, lobby.ada, { t: "join", name: "Zed" });
    expect(lobby.storage.writes).toBe(before);
    expect(lobby.ada.sent).toEqual([]);

    await more.slice(1).reduce(async (previous, socket) => {
      await previous;
      await disconnect(lobby, socket);
    }, Promise.resolve());
    expect(connectedIn(lobby.host.lastHostView(), adaId)).toBe(false);
  });
});

describe("sockets per room", () => {
  it("has space for a full room at its limit, with people still joining", () => {
    const seats = (MAX_PLAYERS + 1) * MAX_SOCKETS_PER_SEAT;
    expect(MAX_SOCKETS_PER_ROOM - seats).toBeGreaterThanOrEqual(MAX_PLAYERS);
  });

  it("closes the oldest socket that never joined, never a player's or the TV's", async () => {
    const lobby = await makeLobby();
    const seated = [lobby.host, lobby.ada, lobby.bo, lobby.cy];
    const strangers = Array.from(
      { length: MAX_SOCKETS_PER_ROOM - seated.length },
      () => {
        lobby.clock.advance(1_000);
        return accept(lobby);
      },
    );
    expect(closedOf(strangers).every((closed) => closed === null)).toBe(true);

    const late = await joinPlayer(lobby, "Late");

    expect(strangers[0]?.closed).toEqual(CROWDED_OUT);
    expect(closedOf(strangers.slice(1)).every((closed) => closed === null)).toBe(true);
    expect(closedOf([...seated, late])).toEqual([null, null, null, null, null]);
    expect(late.lastPlayerView()?.players).toHaveLength(4);
  });
});

describe("one budget per player", () => {
  it("does not grow with the number of sockets", async () => {
    const lobby = await makeLobby();
    const tabs = [lobby.ada, ...(await reopenMany(lobby, lobby.ada, 3))];
    const before = lobby.storage.writes;

    await floodThrough(lobby, tabs, BURST * tabs.length);

    expect(lobby.storage.writes - before).toBeLessThanOrEqual(BURST);
  });

  it("does not start over with a new connection", async () => {
    const lobby = await makeLobby();
    await floodThrough(lobby, [lobby.ada], BURST);
    const token = welcomedToken(lobby.ada) ?? "";
    await disconnect(lobby, lobby.ada);
    const back = accept(lobby);
    await send(lobby.hub, back, { t: "join", name: "", token });
    const before = lobby.storage.writes;

    await floodThrough(lobby, [back], BURST);

    expect(lobby.storage.writes).toBe(before);
  });

  it("is each player's own", async () => {
    const lobby = await makeLobby();
    await floodThrough(lobby, [lobby.ada], BURST * 2);
    const before = lobby.storage.writes;

    await send(lobby.hub, lobby.bo, { t: "set-avatar", avatar: "egg" });

    expect(lobby.storage.writes).toBe(before + 1);
  });
});

describe("views per broadcast", () => {
  it("builds each view once, and still sends it to every tab", async () => {
    const lobby = await makeLobby();
    await send(lobby.hub, lobby.ada, { t: "start-game" });
    const tabs = [lobby.ada, ...(await reopenMany(lobby, lobby.ada, 3))];
    const secondTv = await connectHost(lobby);
    const adaId = welcomedPlayerId(lobby.ada);
    const playerView = vi.spyOn(imposter, "playerView");
    const hostView = vi.spyOn(imposter, "hostView");
    for (const socket of [...tabs, lobby.host, secondTv]) socket.clearSent();

    await send(lobby.hub, lobby.bo, { t: "set-avatar", avatar: "egg" });

    expect(playerView).toHaveBeenCalledTimes(3);
    expect(hostView).toHaveBeenCalledTimes(1);
    expect(tabs.map((tab) => tab.lastPlayerView()?.you)).toEqual([adaId, adaId, adaId, adaId]);
    expect([lobby.host, secondTv].map((tv) => tv.lastHostView()?.role)).toEqual(["host", "host"]);
  });
});
