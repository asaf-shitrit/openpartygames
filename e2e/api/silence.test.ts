// A silent phone against the real runtime. When a socket last pinged is Cloudflare's own record,
// kept while the room sleeps, so only a real Worker can show that the room reads it right. It
// takes as long as the limit does: there is no clock to move here.

import { expect, it } from "vitest";
import { imposterHostViewSchema } from "../../games/imposter/src/state";
import { PING_EVERY_MS, type HostRoomView } from "../../packages/protocol/src/index";
import { SILENT_AFTER_MS } from "../../apps/worker/src/silence";
import { createRoom, hostClient, playerClient, type SocketClient } from "./client";

const WAIT_MS = 15_000;

function tvView(tv: SocketClient): HostRoomView {
  const view = tv.latest;
  if (view === null || view.role !== "host") throw new Error("expected the TV's view");
  return view;
}

/** Who is giving a clue; null outside a clue turn. */
function speakerId(tv: SocketClient): string | null {
  if (tv.latest === null) return null;
  const { game } = tvView(tv);
  return game ? imposterHostViewSchema.parse(game.view).currentSpeakerId : null;
}

function isHere(tv: SocketClient, player: SocketClient): boolean {
  return tvView(tv).players.some((seat) => seat.id === player.playerId && seat.connected);
}

it("drops a phone that stops pinging, keeps the rest, and gives its turn back", async () => {
  const { code, hostToken } = await createRoom();
  const tv = await hostClient(code, hostToken);
  const ada = await playerClient(code, "Ada");
  const players = [ada, await playerClient(code, "Bo"), await playerClient(code, "Cy")];
  ada.send({ t: "start-game" });
  await tv.waitFor((client) => tvView(client).game !== null, WAIT_MS, "the game");
  ada.send({ t: "skip-phase" });
  await tv.waitFor((client) => speakerId(client) !== null, WAIT_MS, "a clue turn");

  const frozen = players.find((player) => player.playerId === speakerId(tv));
  if (!frozen) throw new Error("nobody is giving a clue");
  const awake = [tv, ...players.filter((player) => player !== frozen)];
  const turnEnds = tvView(tv).game?.deadline ?? 0;
  const pings = setInterval(() => {
    for (const client of awake) client.sendRaw("ping");
  }, PING_EVERY_MS);

  try {
    // Nothing but pings from here on, so the room goes to sleep and has to wake itself.
    await tv.waitFor((client) => !isHere(client, frozen), SILENT_AFTER_MS + WAIT_MS, "the drop");
    expect(Date.now()).toBeLessThan(turnEnds);
    expect(speakerId(tv)).toBe(frozen.playerId);
    expect(tvView(tv).game?.deadline).toBeLessThan(turnEnds);
    expect(awake.map((client) => client.closed)).toEqual([false, false, false]);
    await expect.poll(() => frozen.closed, { timeout: WAIT_MS }).toBe(true);

    const back = await playerClient(code, "", frozen.token ?? "");
    await tv.waitFor((client) => isHere(client, frozen), WAIT_MS, "the return");
    expect(back.playerId).toBe(frozen.playerId);
    expect(speakerId(tv)).toBe(frozen.playerId);
    expect(tvView(tv).game?.deadline).toBe(turnEnds);
    awake.push(back);
  } finally {
    clearInterval(pings);
    // Not awaited: `wrangler dev` can take half a minute to finish a close, and nothing follows.
    for (const client of awake) void client.close();
  }
});
