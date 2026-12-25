// A deploy can take away the game a room is in the middle of: removed, or renamed, which is the
// same thing to a saved room. Nothing can draw, time or finish that game any more, so the room
// has to notice on its way back and return everyone to the lobby.
import { describe, expect, it } from "vitest";
import { imposter } from "@opg/game-imposter";
import type { AnyGame } from "@opg/sdk";
import {
  accept,
  connectHost,
  joinPlayer,
  makeHub,
  restartHub,
  send,
  storedRoom,
  welcomedPlayerId,
  welcomedToken,
  type FakeSocket,
  type HubHarness,
} from "./fixtures/hub";
import { GAMES } from "./games";
import { IDLE_MS, RECONNECT_GRACE_MS } from "./room-hub";

const WITHOUT_IMPOSTER = GAMES.filter((game) => game.id !== "imposter");
const RENAMED_IMPOSTER: AnyGame[] = [
  { ...imposter, id: "imposter-two" },
  ...WITHOUT_IMPOSTER,
];

interface Game extends HubHarness {
  ada: FakeSocket;
  bo: FakeSocket;
}

/** A room in the middle of Imposter; Ada is the VIP. */
async function makeGame(): Promise<Game> {
  const harness = makeHub();
  await harness.hub.init("BCDF", "host-token");
  await connectHost(harness);
  const ada = await joinPlayer(harness, "Ada");
  const bo = await joinPlayer(harness, "Bo");
  await joinPlayer(harness, "Cy");
  await send(harness.hub, ada, { t: "start-game" });
  expect(storedRoom(harness.storage.stored)?.phase).toBe("in-game");
  return { ...harness, ada, bo };
}

/** The phone behind `old` finding its way back after a deploy dropped its socket. */
async function comeBack(harness: HubHarness, old: FakeSocket): Promise<FakeSocket> {
  const phone = accept(harness);
  await send(harness.hub, phone, {
    t: "join",
    name: "",
    token: welcomedToken(old) ?? "",
  });
  return phone;
}

describe("RoomHub, a deploy that removed the running game", () => {
  it("brings every returning screen to the lobby and tells it why", async () => {
    const game = await makeGame();
    const deployed = restartHub(game, WITHOUT_IMPOSTER);

    const ada = await comeBack(deployed, game.ada);
    const bo = await comeBack(deployed, game.bo);
    const host = await connectHost(deployed);

    for (const view of [ada.lastPlayerView(), bo.lastPlayerView(), host.lastHostView()]) {
      expect(view?.phase).toBe("lobby");
      expect(view?.lobbyScreen).toBe("results");
      expect(view?.lastResult).toMatchObject({
        completed: false,
        gameRemoved: true,
        winnerIds: [],
      });
    }
  });

  it("selects a game this build has, and lets the VIP play on", async () => {
    const game = await makeGame();
    const deployed = restartHub(game, RENAMED_IMPOSTER);
    const ada = await comeBack(deployed, game.ada);
    const known = RENAMED_IMPOSTER.map((g) => g.id);
    expect(known).toContain(ada.lastPlayerView()?.selectedGameId);

    await comeBack(deployed, game.bo);
    await connectHost(deployed);
    await send(deployed.hub, ada, { t: "pick-game", gameId: "imposter-two" });
    await send(deployed.hub, ada, { t: "start-game" });

    expect(ada.lastPlayerView()?.game?.id).toBe("imposter-two");
    expect(ada.lastPlayerView()?.you).toBe(welcomedPlayerId(game.ada));
  });

  it("records no match for the game it lost, and a whole count for the next one", async () => {
    const game = await makeGame();
    const deployed = restartHub(game, RENAMED_IMPOSTER);
    const ada = await comeBack(deployed, game.ada);
    await comeBack(deployed, game.bo);
    await connectHost(deployed);
    expect(deployed.stats.recorded).toEqual([]);

    await send(deployed.hub, ada, { t: "pick-game", gameId: "imposter-two" });
    await send(deployed.hub, ada, { t: "start-game" });
    await send(deployed.hub, ada, { t: "end-game" });

    expect(deployed.stats.recorded).toHaveLength(1);
    expect(deployed.stats.recorded[0]).toMatchObject({
      gameId: "imposter-two",
      awakePartial: false,
    });
  });

  it("saves the way out, so the next process finds a lobby too", async () => {
    const deployed = restartHub(await makeGame(), WITHOUT_IMPOSTER);

    await deployed.hub.alarm();

    expect(storedRoom(deployed.storage.stored)?.phase).toBe("lobby");
  });

  it("deletes the room once nobody has come back to it", async () => {
    const deployed = restartHub(await makeGame(), WITHOUT_IMPOSTER);
    await deployed.hub.alarm();
    deployed.clock.advance(RECONNECT_GRACE_MS);
    await deployed.hub.alarm();
    expect(deployed.storage.deletions).toBe(0);

    deployed.clock.advance(IDLE_MS);
    await deployed.hub.alarm();

    expect(deployed.storage.deletions).toBe(1);
  });

  it("leaves a running game alone when the build still has it", async () => {
    const restarted = restartHub(await makeGame());

    await restarted.hub.alarm();

    expect(storedRoom(restarted.storage.stored)?.phase).toBe("in-game");
  });
});
