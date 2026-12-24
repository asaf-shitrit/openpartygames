// A room reads its pack catalog when it is created. If that read fails the room still opens, and
// it has to ask again, or it can never start a game. An answer, even an empty one, is final.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PackMeta } from "@opg/sdk";
import {
  accept,
  connectHost,
  joinPlayer,
  makeHub,
  restartHub,
  send,
  welcomedToken,
  WORD_PACK,
  type FakeSocket,
  type HubHarness,
} from "./fixtures/hub";
import { CATALOG_RETRY_MS } from "./room-hub";

/** A new room whose catalog read failed, with the database still down. */
async function makeUnreadRoom(): Promise<HubHarness> {
  const harness = makeHub();
  harness.content.catalogFails = true;
  await harness.hub.init("BCDF", "host-token");
  expect(harness.content.catalogReads).toBe(1);
  return harness;
}

function packsSeenBy(socket: FakeSocket) {
  return socket.lastPlayerView()?.packs.map(({ id, enabled }) => ({ id, enabled }));
}

const LOADED = [{ id: WORD_PACK.id, enabled: true }];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a catalog that could not be read", () => {
  it("is read again when someone connects, and the room can start a game", async () => {
    const room = await makeUnreadRoom();
    room.content.catalogFails = false;

    await connectHost(room);
    const ada = await joinPlayer(room, "Ada");
    await joinPlayer(room, "Bo");
    await joinPlayer(room, "Cy");
    expect(packsSeenBy(ada)).toEqual(LOADED);
    await send(room.hub, ada, { t: "start-game" });

    expect(ada.lastPlayerView()?.phase).toBe("in-game");
    expect(room.content.catalogReads).toBe(2);
  });

  it("is still known to be unread after an eviction", async () => {
    const evicted = restartHub(await makeUnreadRoom());
    evicted.content.catalogFails = false;

    const ada = await joinPlayer(evicted, "Ada");

    expect(packsSeenBy(ada)).toEqual(LOADED);
  });

  it("is read again when the VIP picks a game, with everyone already here", async () => {
    const room = await makeUnreadRoom();
    const ada = await joinPlayer(room, "Ada");
    const bo = await joinPlayer(room, "Bo");
    room.content.catalogFails = false;
    room.clock.advance(CATALOG_RETRY_MS);
    const reads = room.content.catalogReads;

    await send(room.hub, bo, { t: "pick-game", gameId: "imposter" });
    expect(room.content.catalogReads).toBe(reads);
    await send(room.hub, ada, { t: "pick-game", gameId: "imposter" });

    expect(packsSeenBy(ada)).toEqual(LOADED);
    expect(packsSeenBy(bo)).toEqual(LOADED);
  });

  it("is not read for other messages, nor twice in a row while the database is down", async () => {
    const room = await makeUnreadRoom();
    const ada = await joinPlayer(room, "Ada");
    expect(room.content.catalogReads).toBe(2);

    await joinPlayer(room, "Bo");
    await send(room.hub, ada, { t: "pick-game", gameId: "real-or-nah" });
    expect(room.content.catalogReads).toBe(2);

    room.clock.advance(CATALOG_RETRY_MS);
    await send(room.hub, ada, { t: "set-avatar", avatar: "ghost" });
    await send(room.hub, ada, { t: "set-locked", locked: true });
    expect(room.content.catalogReads).toBe(2);

    await send(room.hub, ada, { t: "pick-game", gameId: "imposter" });
    expect(room.content.catalogReads).toBe(3);
  });

  it("ignores a slow second answer once the VIP has chosen packs from the first", async () => {
    const room = await makeUnreadRoom();
    const answers: ((packs: PackMeta[]) => void)[] = [];
    vi.spyOn(room.content, "listPacks").mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const ada = accept(room);
    const first = send(room.hub, ada, { t: "join", name: "Ada" });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    room.clock.advance(CATALOG_RETRY_MS);
    const second = send(room.hub, accept(room), { t: "join", name: "Bo" });
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[0]?.([WORD_PACK]);
    await first;
    await send(room.hub, ada, { t: "set-pack", packId: WORD_PACK.id, enabled: false });

    answers[1]?.([]);
    await second;

    expect(packsSeenBy(ada)).toEqual([{ id: WORD_PACK.id, enabled: false }]);
  });
});

describe("a catalog that was read", () => {
  it("is never read again, so the VIP's choices stand", async () => {
    const room = makeHub();
    await room.hub.init("BCDF", "host-token");
    const ada = await joinPlayer(room, "Ada");
    await send(room.hub, ada, { t: "set-pack", packId: WORD_PACK.id, enabled: false });

    const restarted = restartHub(room);
    const back = accept(restarted);
    const token = welcomedToken(ada) ?? "";
    await send(restarted.hub, back, { t: "join", name: "", token });
    await send(restarted.hub, back, { t: "pick-game", gameId: "imposter" });

    expect(room.content.catalogReads).toBe(1);
    expect(packsSeenBy(back)).toEqual([{ id: WORD_PACK.id, enabled: false }]);
  });

  it("is not read again for being empty", async () => {
    const room = makeHub();
    room.content.packs = [];
    await room.hub.init("BCDF", "host-token");
    await joinPlayer(room, "Ada");

    await joinPlayer(restartHub(room), "Bo");

    expect(room.content.catalogReads).toBe(1);
  });

  it("stops being unread when the retry finds it empty, across an eviction too", async () => {
    const room = await makeUnreadRoom();
    room.content.catalogFails = false;
    room.content.packs = [];
    await joinPlayer(room, "Ada");
    expect(room.content.catalogReads).toBe(2);
    room.clock.advance(CATALOG_RETRY_MS);

    await joinPlayer(restartHub(room), "Bo");

    expect(room.content.catalogReads).toBe(2);
  });
});
