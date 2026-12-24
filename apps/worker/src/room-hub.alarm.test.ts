// The room has one alarm, and everything that must happen without a tap hangs on it: phase
// deadlines, the end of a restart's grace, the crown moving on, the idle sweep. Booking it is a
// storage write, so it is booked only when its time moves. These hold both halves of that: no
// write that changes nothing, and never a room left with no alarm or a late one.
import { describe, expect, it, vi } from "vitest";
import { imposterPlayerViewSchema } from "@opg/game-imposter/views";
import { VIP_GRACE_MS } from "@opg/sdk";
import {
  accept,
  connectHost,
  disconnect,
  joinPlayer,
  makeHub,
  restartHub,
  send,
  wakeHub,
  welcomedToken,
  type FakeSocket,
  type HubHarness,
} from "./fixtures/hub";
import { IDLE_MS, RECONNECT_GRACE_MS } from "./room-hub";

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

/** Rings the alarm at its time, taking it off storage first, as the platform does. */
async function ring(harness: HubHarness): Promise<void> {
  const at = harness.storage.alarmAt;
  if (at === undefined) throw new Error("no alarm is booked");
  harness.clock.advance(Math.max(0, at - harness.clock.now()));
  harness.storage.alarmAt = undefined;
  await harness.hub.alarm();
}

/** Two real changes to the room, a second apart. */
async function changeAvatars(harness: HubHarness, socket: FakeSocket): Promise<void> {
  harness.clock.advance(1_000);
  await send(harness.hub, socket, { t: "set-avatar", avatar: "ghost" });
  harness.clock.advance(1_000);
  await send(harness.hub, socket, { t: "set-avatar", avatar: "robot" });
}

async function everyoneLeaves(lobby: Lobby): Promise<void> {
  await disconnect(lobby, lobby.host);
  await disconnect(lobby, lobby.bo);
  await disconnect(lobby, lobby.cy);
  await disconnect(lobby, lobby.ada);
}

/** Skips ahead to the vote. Unlike a clue turn, it is over before a silent phone could matter. */
async function skipToVote(lobby: Lobby): Promise<void> {
  const game = lobby.ada.lastPlayerView()?.game;
  if (!game) throw new Error("no game is on");
  if (imposterPlayerViewSchema.parse(game.view).phase === "vote") return;
  await send(lobby.hub, lobby.ada, { t: "skip-phase" });
  await skipToVote(lobby);
}

function deadlineIn(socket: FakeSocket): number | null | undefined {
  return socket.lastPlayerView()?.game?.deadline;
}

describe("RoomHub alarm writes", () => {
  it("books nothing for a lobby message, which moves no wake time", async () => {
    const lobby = await makeLobby();
    const booked = lobby.storage.alarms.length;

    await changeAvatars(lobby, lobby.bo);
    await lobby.hub.message(lobby.bo, "not json");

    expect(lobby.storage.alarms).toHaveLength(booked);
  });

  it("books nothing for a message inside a phase, and books again when the phase moves", async () => {
    const lobby = await makeLobby();
    await send(lobby.hub, lobby.ada, { t: "start-game" });
    await skipToVote(lobby);
    expect(lobby.storage.alarmAt).toBe(deadlineIn(lobby.ada));
    const booked = lobby.storage.alarms.length;

    await changeAvatars(lobby, lobby.bo);
    expect(lobby.storage.alarms).toHaveLength(booked);

    await send(lobby.hub, lobby.ada, { t: "skip-phase" });
    expect(lobby.storage.alarms).toHaveLength(booked + 1);
    expect(lobby.storage.alarmAt).toBe(deadlineIn(lobby.ada));
  });
});

describe("RoomHub never loses its alarm", () => {
  it("books the next one after one rings in a quiet lobby", async () => {
    const lobby = await makeLobby();

    await ring(lobby);

    expect(lobby.storage.alarmAt).toBe(lobby.clock.now() + IDLE_MS);
  });

  it("books the same time again when an alarm rings before the phase is due", async () => {
    const lobby = await makeLobby();
    await send(lobby.hub, lobby.ada, { t: "start-game" });
    const due = deadlineIn(lobby.ada);

    lobby.storage.alarmAt = undefined;
    await lobby.hub.alarm();

    expect(lobby.storage.alarmAt).toBe(due);
  });

  it("books again after a ring that failed halfway, on whatever wakes the room next", async () => {
    const lobby = await makeLobby();
    lobby.storage.alarmFailures = 1;
    await expect(ring(lobby)).rejects.toThrow("alarm unavailable");
    expect(lobby.storage.alarmAt).toBeUndefined();

    await changeAvatars(lobby, lobby.bo);

    expect(lobby.storage.alarmAt).toBeDefined();
  });

  it("does not trust a booking whose time has passed without a ring", async () => {
    const lobby = await makeLobby();
    await send(lobby.hub, lobby.ada, { t: "start-game" });
    lobby.clock.advance(IDLE_MS);
    lobby.storage.alarmAt = undefined;

    await send(lobby.hub, lobby.bo, { t: "set-avatar", avatar: "ghost" });

    expect(lobby.storage.alarmAt).toBe(deadlineIn(lobby.bo));
  });

  it.each([
    ["a restart", restartHub],
    ["hibernation", wakeHub],
  ])("books its own alarm in a new process after %s", async (_what, revive) => {
    const lobby = await makeLobby();
    const revived = revive(lobby);
    revived.storage.alarmAt = undefined;

    await revived.hub.message(accept(revived), "not json");

    expect(revived.storage.alarmAt).toBe(revived.clock.now() + RECONNECT_GRACE_MS);
  });

  it("books one for a new room on the instance that just deleted an idle one", async () => {
    const lobby = await makeLobby();
    await everyoneLeaves(lobby);
    await ring(lobby); // the VIP's grace
    await ring(lobby);
    expect(lobby.storage.deletions).toBe(1);
    expect(lobby.storage.alarmAt).toBeUndefined();

    await lobby.hub.init("BCDF", "host-token");

    expect(lobby.storage.alarmAt).toBe(lobby.clock.now() + IDLE_MS);
  });

  it("deletes a room exactly two hours after the last person left", async () => {
    const lobby = await makeLobby();
    lobby.clock.advance(IDLE_MS / 2);
    await everyoneLeaves(lobby);
    const left = lobby.clock.now();

    await ring(lobby);
    expect(lobby.clock.now()).toBe(left + VIP_GRACE_MS);
    await ring(lobby);

    expect(lobby.clock.now()).toBe(left + IDLE_MS);
    expect(lobby.storage.deletions).toBe(1);
  });

  it("does not ring in a loop for a game nobody has been in for hours", async () => {
    const lobby = await makeLobby();
    await send(lobby.hub, lobby.ada, { t: "start-game" });
    await everyoneLeaves(lobby);
    lobby.clock.advance(IDLE_MS * 2);

    await ring(lobby);

    expect(lobby.storage.alarmAt).toBeGreaterThan(lobby.clock.now());
  });

  it("books the end of a grace whose first booking failed", async () => {
    const lobby = await makeLobby();
    await ring(lobby);
    const restarted = restartHub(lobby);
    const phone = accept(restarted);
    vi.spyOn(restarted.storage, "setAlarm").mockRejectedValueOnce(new Error("alarm unavailable"));
    await expect(restarted.hub.message(phone, "not json")).rejects.toThrow("alarm unavailable");

    const token = welcomedToken(lobby.bo) ?? "";
    await send(restarted.hub, phone, { t: "join", name: "Bo", token });

    expect(restarted.storage.alarmAt).toBe(restarted.clock.now() + RECONNECT_GRACE_MS);
  });
});
