// A phone that freezes or loses its network without closing its socket. Its pings are answered by
// the runtime and never reach the room, so only the room's alarm can notice that they stopped.
import { describe, expect, it } from "vitest";
import { LEFT_PLAYER_GRACE_MS, VIP_GRACE_MS } from "@opg/sdk";
import { PING_EVERY_MS } from "@opg/protocol";
import { imposterHostViewSchema } from "@opg/game-imposter/views";
import {
  accept,
  connectedIn,
  connectHost,
  joinPlayer,
  makeHub,
  restartHub,
  send,
  wakeHub,
  welcomedPlayerId,
  welcomedToken,
  type FakeSocket,
  type HubHarness,
} from "./fixtures/hub";
import { SILENT, SILENT_AFTER_MS } from "./silence";

interface Table extends HubHarness {
  host: FakeSocket;
  /** Ada is the VIP. */
  ada: FakeSocket;
  bo: FakeSocket;
  cy: FakeSocket;
}

async function makeLobby(): Promise<Table> {
  const harness = makeHub();
  await harness.hub.init("BCDF", "host-token");
  const host = await connectHost(harness);
  const ada = await joinPlayer(harness, "Ada");
  const bo = await joinPlayer(harness, "Bo");
  const cy = await joinPlayer(harness, "Cy");
  return { ...harness, host, ada, bo, cy };
}

/** An Imposter game on its first clue turn, the longest any game waits for one phone. */
async function makeClueTurn(): Promise<Table> {
  const table = await makeLobby();
  await send(table.hub, table.ada, { t: "start-game" });
  await send(table.hub, table.ada, { t: "skip-phase" });
  return table;
}

function everyone(table: Table): FakeSocket[] {
  return [table.host, table.ada, table.bo, table.cy];
}

const STEP_MS = 1_000;

/**
 * Lets time pass the way the platform does: `awake` sockets ping on schedule, which the room never
 * hears about, and the alarm rings when it is due.
 */
async function pass(harness: HubHarness, ms: number, awake: FakeSocket[]): Promise<void> {
  const { clock, storage } = harness;
  const until = clock.now() + ms;
  await Array.from({ length: Math.ceil(ms / STEP_MS) }).reduce(async (previous) => {
    await previous;
    clock.advance(Math.min(STEP_MS, until - clock.now()));
    const now = clock.now();
    for (const socket of awake) {
      if (now - socket.heardAt() >= PING_EVERY_MS) socket.heard(now);
    }
    if (storage.alarmAt === undefined || storage.alarmAt > now) return;
    storage.alarmAt = undefined;
    await harness.hub.alarm();
  }, Promise.resolve());
}

function without(sockets: FakeSocket[], frozen: FakeSocket): FakeSocket[] {
  return sockets.filter((socket) => socket !== frozen);
}

/** Whose clue it is, by the socket of the player giving it. */
function speaker(table: Table): FakeSocket {
  const id = speakerId(table.host);
  const found = [table.ada, table.bo, table.cy].find((socket) => welcomedPlayerId(socket) === id);
  if (!found) throw new Error("nobody is giving a clue");
  return found;
}

function speakerId(host: FakeSocket): string | null {
  const game = host.lastHostView()?.game;
  return game ? imposterHostViewSchema.parse(game.view).currentSpeakerId : null;
}

function idOf(socket: FakeSocket): string {
  return welcomedPlayerId(socket) ?? "";
}

/** Whether the TV shows this player as here. */
function isHere(table: Table, socket: FakeSocket): boolean {
  return connectedIn(table.host.lastHostView(), idOf(socket));
}

function deadlineOf(table: Table): number | null | undefined {
  return table.host.lastHostView()?.game?.deadline;
}

/** The player's page is back: a new socket that joins with the token it kept. */
async function comeBack(harness: HubHarness, lost: FakeSocket): Promise<FakeSocket> {
  const socket = accept(harness);
  await send(harness.hub, socket, { t: "join", name: "", token: welcomedToken(lost) ?? "" });
  return socket;
}

const LOST = { code: 1000, reason: SILENT };

describe("a player whose phone goes silent", () => {
  it("holds up their own turn for the limit and a short grace, not the full two minutes", async () => {
    const table = await makeClueTurn();
    const frozen = speaker(table);
    const awake = without(everyone(table), frozen);

    await pass(table, SILENT_AFTER_MS + LEFT_PLAYER_GRACE_MS - STEP_MS, awake);
    expect(speaker(table)).toBe(frozen);
    expect(isHere(table, frozen)).toBe(false);
    await pass(table, 2 * STEP_MS, awake);

    expect(speaker(table)).not.toBe(frozen);
    expect(frozen.closed).toEqual(LOST);
    expect(awake.map((socket) => socket.closed)).toEqual([null, null, null]);
  });

  it("never drops phones that ping as slowly as a hidden tab does", async () => {
    const table = await makeClueTurn();
    const minute = 60_000;

    await Array.from({ length: 5 }).reduce(async (previous) => {
      await previous;
      await pass(table, minute, []);
      for (const socket of everyone(table)) socket.heard(table.clock.now());
    }, Promise.resolve());

    expect(everyone(table).map((socket) => socket.closed)).toEqual([null, null, null, null]);
  });

  it("counts a tap as well as a ping, for a phone whose timers have only just woken up", async () => {
    const table = await makeClueTurn();
    const waking = speaker(table);
    const awake = without(everyone(table), waking);
    await pass(table, SILENT_AFTER_MS - STEP_MS, awake);

    await send(table.hub, waking, { t: "set-avatar", avatar: "ghost" });
    await pass(table, PING_EVERY_MS, awake);

    expect(waking.closed).toBeNull();
    expect(speaker(table)).toBe(waking);
  });

  it("keeps a seat that is still heard through another tab", async () => {
    const table = await makeClueTurn();
    const first = speaker(table);
    const frozenTab = await comeBack(table, first);

    await pass(table, SILENT_AFTER_MS + 2 * STEP_MS, everyone(table));

    expect(table.clock.now() - frozenTab.heardAt()).toBeGreaterThan(SILENT_AFTER_MS);
    expect(isHere(table, first)).toBe(true);
    expect(speaker(table)).toBe(first);
  });

  it("comes back on a new socket to the same seat, the same turn and the time it had", async () => {
    const table = await makeClueTurn();
    const frozen = speaker(table);
    const deadline = deadlineOf(table);
    await pass(table, SILENT_AFTER_MS + STEP_MS, without(everyone(table), frozen));
    expect(deadlineOf(table)).toBeLessThan(deadline ?? 0);

    const back = await comeBack(table, frozen);

    expect(idOf(back)).toBe(idOf(frozen));
    expect(isHere(table, frozen)).toBe(true);
    expect(speakerId(table.host)).toBe(idOf(frozen));
    expect(deadlineOf(table)).toBe(deadline);
  });

  it("is not dropped a second time by what its old socket still sends", async () => {
    const table = await makeClueTurn();
    table.sockets.clientsAnswerClose = false;
    const frozen = speaker(table);
    const awake = without(everyone(table), frozen);
    await pass(table, SILENT_AFTER_MS + STEP_MS, awake);
    const back = await comeBack(table, frozen);

    await send(table.hub, frozen, { t: "set-avatar", avatar: "ghost" });
    await table.hub.close(frozen);
    await pass(table, PING_EVERY_MS, [...awake, back]);

    expect(isHere(table, frozen)).toBe(true);
    expect(back.closed).toBeNull();
  });
});

describe("the room leader's phone goes silent", () => {
  it("passes the crown on a minute after the room notices", async () => {
    const table = await makeClueTurn();
    const awake = without(everyone(table), table.ada);

    await pass(table, SILENT_AFTER_MS + STEP_MS, awake);
    expect(table.host.lastHostView()?.vipId).toBe(idOf(table.ada));
    await pass(table, VIP_GRACE_MS, awake);

    expect(table.host.lastHostView()?.vipId).toBe(idOf(table.bo));
  });

  it("leaves the crown with a leader who is back within that minute", async () => {
    const table = await makeClueTurn();
    const awake = without(everyone(table), table.ada);
    await pass(table, SILENT_AFTER_MS + STEP_MS, awake);

    const back = await comeBack(table, table.ada);
    await pass(table, VIP_GRACE_MS, [...awake, back]);

    expect(table.host.lastHostView()?.vipId).toBe(idOf(table.ada));
  });
});

describe("the TV goes silent", () => {
  it("never moves the players' clock, and is shown as gone once the room wakes anyway", async () => {
    const table = await makeClueTurn();
    const first = speaker(table);
    const deadline = deadlineOf(table);
    const phones = without(everyone(table), table.host);

    await pass(table, SILENT_AFTER_MS + PING_EVERY_MS, phones);

    expect(table.host.closed).toEqual(LOST);
    expect(first.lastPlayerView()?.hostConnected).toBe(false);
    expect(first.lastPlayerView()?.game?.deadline).toBe(deadline);
    expect(phones.map((socket) => socket.closed)).toEqual([null, null, null]);

    const tv = await connectHost(table);
    expect(tv.lastHostView()?.hostConnected).toBe(true);
    expect(speakerId(tv)).toBe(idOf(first));
  });
});

describe("everyone goes silent at once", () => {
  it("drops nobody, so the game is where they left it when they come back", async () => {
    const table = await makeClueTurn();
    const first = speaker(table);

    await pass(table, SILENT_AFTER_MS + PING_EVERY_MS, []);
    for (const socket of everyone(table)) socket.heard(table.clock.now());
    await pass(table, STEP_MS, everyone(table));

    expect(everyone(table).map((socket) => socket.closed)).toEqual([null, null, null, null]);
    expect(speaker(table)).toBe(first);
  });

  it("does not keep waking a room where nobody can be dropped", async () => {
    const table = await makeClueTurn();
    const booked = table.storage.alarms.length;

    await pass(table, SILENT_AFTER_MS + PING_EVERY_MS, []);

    // The check that found everyone silent, and the end of the turn.
    expect(table.storage.alarms.length - booked).toBeLessThanOrEqual(2);
  });

  it("notices those still missing as soon as one of them taps", async () => {
    const table = await makeClueTurn();
    const first = speaker(table);
    const [other, third] = without([table.ada, table.bo, table.cy], first);
    if (!other || !third) throw new Error("expected three players");
    await pass(table, SILENT_AFTER_MS + PING_EVERY_MS, [table.host]);

    await send(table.hub, other, { t: "set-avatar", avatar: "ghost" });
    await pass(table, STEP_MS, [table.host, other]);

    expect([other, first, third].map((socket) => isHere(table, socket))).toEqual([true, false, false]);
  });
});

describe("a restart in the middle", () => {
  it("notices the silence after the room has slept through it", async () => {
    const table = await makeClueTurn();
    const frozen = speaker(table);
    const awake = without(everyone(table), frozen);
    await pass(table, PING_EVERY_MS, awake);

    const woken = { ...table, ...wakeHub(table) };
    await pass(woken, SILENT_AFTER_MS + LEFT_PLAYER_GRACE_MS - PING_EVERY_MS + STEP_MS, awake);

    expect(frozen.closed).toEqual(LOST);
    expect(speaker(woken)).not.toBe(frozen);
  });

  it("still ends the turn when the process dies just after the drop", async () => {
    const table = await makeClueTurn();
    const frozen = speaker(table);
    await pass(table, SILENT_AFTER_MS + STEP_MS, without(everyone(table), frozen));

    const restarted = restartHub(table);
    const host = await connectHost(restarted);
    const others = without([table.ada, table.bo, table.cy], frozen);
    const back = await Promise.all(others.map((socket) => comeBack(restarted, socket)));
    await pass(restarted, LEFT_PLAYER_GRACE_MS, [host, ...back]);

    expect(speakerId(host)).not.toBe(idOf(frozen));
    expect(back.map((socket) => connectedIn(host.lastHostView(), idOf(socket)))).toEqual([true, true]);
  });

  it("gives phones the usual time to come back, however long ago the room last heard them", async () => {
    const table = await makeClueTurn();
    const first = speaker(table);
    await pass(table, PING_EVERY_MS, everyone(table));

    const restarted = restartHub(table);
    const host = await connectHost(restarted);
    await pass(restarted, 10 * STEP_MS, [host]);

    const back = await comeBack(restarted, first);
    expect(speakerId(host)).toBe(idOf(back));
    expect(host.lastHostView()?.players.every((player) => player.connected)).toBe(true);
  });
});

describe("what the check costs", () => {
  it("wakes no lobby, where a silent phone holds nobody up", async () => {
    const lobby = await makeLobby();
    const booked = lobby.storage.alarms.length;

    await pass(lobby, 10 * SILENT_AFTER_MS, [lobby.host]);

    expect(lobby.storage.alarms).toHaveLength(booked);
    expect(everyone(lobby).map((socket) => socket.closed)).toEqual([null, null, null, null]);
  });

  it("adds no wake to a phase that ends sooner than a check could help", async () => {
    const table = await makeLobby();

    await send(table.hub, table.ada, { t: "start-game" });

    expect(table.storage.alarmAt).toBe(deadlineOf(table));
  });

  it("writes nothing for messages while the pings keep moving the check", async () => {
    const table = await makeClueTurn();
    // No two phones ping at the same moment, so the next check is a new time for every message.
    everyone(table).forEach((socket, index) => socket.heard(table.clock.now() - index * 6 * STEP_MS));
    const booked = table.storage.alarms.length;

    await Array.from({ length: 10 }).reduce(async (previous, _unused, index) => {
      await previous;
      await pass(table, 5 * STEP_MS, everyone(table));
      const avatar = index % 2 === 0 ? "ghost" : "robot";
      await send(table.hub, table.bo, { t: "set-avatar", avatar });
    }, Promise.resolve());

    // Ten messages, at most two writes: a check, and the turn's own end once that is nearer.
    expect(table.storage.alarms.length - booked).toBeLessThanOrEqual(2);
  });
});
