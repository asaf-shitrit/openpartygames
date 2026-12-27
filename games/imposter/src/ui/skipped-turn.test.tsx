// @vitest-environment happy-dom
// Confirms that every way a clue turn can be passed without a clue marks that player as
// skipped (never "Done" on TV, never struck through as spoken on no-TV stage, never
// "Your clue is in" on their own phone).
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PlayerId } from "@opg/protocol";
import { createRoom, LEFT_PLAYER_GRACE_MS } from "@opg/sdk";
import type { RoomCore, WordPairContent } from "@opg/sdk";
import { startIdOf } from "@opg/sdk/testing";
import { LocaleProvider } from "@opg/i18n";
import { imposter } from "../index";
import { CLUE_STALL_MS, imposterHostViewSchema, imposterPlayerViewSchema } from "../state";
import type { ImposterAction } from "../state";
import { Host } from "./Host";
import { Phone } from "./Phone";
import { StageClues } from "./stage/Clues";

afterEach(cleanup);

const CONTENT: WordPairContent = {
  kind: "word-pairs",
  items: Array.from({ length: 6 }, (_, i) => ({ crew: `crew-${i}`, decoy: `decoy-${i}` })),
};

const NAMES = ["Ava", "Ben", "Cleo", "Dan"];

function roomInWordCheck() {
  let tokens = 0;
  const room = createRoom({
    code: "BCDF",
    hostToken: "host",
    games: [imposter],
    seed: 11,
    now: 0,
    newToken: () => `tok-${tokens++}`,
    sharedScreen: true,
  });
  room.setHostConnected(true, 0);
  room.setPackCatalog(
    [{ id: "p", name: "Pack", kind: "word-pairs", rating: "family", language: "en", itemCount: 6 }],
    0,
  );
  for (const name of NAMES) {
    room.handle({ kind: "anonymous" }, { t: "join", name }, 0);
  }
  const ids = room.playerIds();
  const vip = ids[0];
  if (vip === undefined) throw new Error("expected players");
  const caller = { kind: "player" as const, playerId: vip };
  room.handle(caller, { t: "pick-game", gameId: imposter.id }, 0);
  const { effects } = room.handle(caller, { t: "start-game" }, 0);
  room.beginGame(CONTENT, 0, startIdOf(effects));
  return { room, vip, ids };
}

function hostGameView(room: RoomCore, now: number) {
  const roomView = room.hostView(now);
  const view = imposterHostViewSchema.parse(roomView.game?.view);
  return { roomView, view };
}

function playerGameView(room: RoomCore, id: PlayerId, now: number) {
  const roomView = room.playerView(id, now);
  const view = imposterPlayerViewSchema.parse(roomView.game?.view);
  return { roomView, view };
}

function act(room: RoomCore, id: PlayerId, action: ImposterAction, now: number): void {
  room.handle({ kind: "player", playerId: id }, { t: "game-action", action }, now);
}

/** Asserts all three surfaces show `skippedId` as skipped rather than done. */
function expectShownAsSkipped(room: RoomCore, skippedId: PlayerId, now: number): void {
  const { roomView: hostRoom, view: hostView } = hostGameView(room, now);
  expect(hostView.phase).toBe("clues");
  expect(hostView.doneSpeakerIds).not.toContain(skippedId);
  expect(hostView.skippedSpeakerIds ?? []).toContain(skippedId);

  const clock = { now: () => now };

  // 1. TV shows "Skipped", not "Done"
  render(
    <Host
      view={hostView}
      room={hostRoom}
      deadline={hostRoom.game?.deadline ?? null}
      timerStartedAt={hostRoom.game?.timerStartedAt ?? null}
      clock={clock}
    />,
    { wrapper: LocaleProvider },
  );
  expect(screen.getByText("Skipped")).toBeTruthy();
  expect(screen.queryByText("Done")).toBeNull();
  cleanup();

  // 2. No-TV stage marks the skipped avatar as skipped, not spoken
  render(<StageClues view={hostView} players={hostRoom.players} />, { wrapper: LocaleProvider });
  expect(screen.getAllByTestId("stage-clues-skipped")).toHaveLength(1);
  expect(screen.queryAllByTestId("stage-clues-spoken")).toHaveLength(0);
  cleanup();

  // 3. The skipped player's own phone says their turn was skipped, never "Your clue is in"
  const { roomView: phoneRoom, view: phoneView } = playerGameView(room, skippedId, now);
  expect(phoneView.myTurnSkipped).toBe(true);
  render(
    <Phone
      view={phoneView}
      room={phoneRoom}
      deadline={phoneRoom.game?.deadline ?? null}
      timerStartedAt={phoneRoom.game?.timerStartedAt ?? null}
      clock={clock}
      send={() => undefined}
      stage={null}
    />,
    { wrapper: LocaleProvider },
  );
  expect(screen.getByText("Your turn was skipped")).toBeTruthy();
  expect(screen.queryByText("Your clue is in")).toBeNull();
  cleanup();
}

describe("passed clue turns are shown as skipped, not done", () => {
  it("when the VIP skips the current speaker", () => {
    const { room, vip } = roomInWordCheck();
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    const first = hostGameView(room, cluesStart).view.currentSpeakerId;
    if (first === null) throw new Error("expected a speaker");

    room.handle({ kind: "player", playerId: vip }, { t: "skip-phase" }, cluesStart + 500);
    expect(hostGameView(room, cluesStart + 500).view.skippedSpeakerIds).toEqual([first]);
    expectShownAsSkipped(room, first, cluesStart + 500);
  });

  it("when the current speaker's time runs out", () => {
    const { room } = roomInWordCheck();
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    const first = hostGameView(room, cluesStart).view.currentSpeakerId;
    if (first === null) throw new Error("expected a speaker");

    const timedOutAt = cluesStart + CLUE_STALL_MS;
    room.tick(timedOutAt);
    expect(hostGameView(room, timedOutAt).view.skippedSpeakerIds).toEqual([first]);
    expectShownAsSkipped(room, first, timedOutAt);
  });

  it("when the current speaker's phone drops mid-turn and grace runs out", () => {
    const { room } = roomInWordCheck();
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    const first = hostGameView(room, cluesStart).view.currentSpeakerId;
    if (first === null) throw new Error("expected a speaker");

    const droppedAt = cluesStart + 1000;
    room.setConnected(first, false, droppedAt);
    const graceEnd = droppedAt + LEFT_PLAYER_GRACE_MS;
    room.tick(graceEnd);

    // Player reconnects after their turn was passed.
    const backAt = graceEnd + 500;
    room.setConnected(first, true, backAt);
    expect(hostGameView(room, backAt).view.skippedSpeakerIds).toEqual([first]);
    expectShownAsSkipped(room, first, backAt);
  });

  it("when a player's phone was already offline before clues started", () => {
    const { room } = roomInWordCheck();
    const first = hostGameView(room, 0).view.clueOrder[0];
    if (first === undefined) throw new Error("expected clue order");

    room.setConnected(first, false, 100);
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    // Player reconnects while the second player is speaking.
    const backAt = cluesStart + 500;
    room.setConnected(first, true, backAt);
    expect(hostGameView(room, backAt).view.skippedSpeakerIds).toEqual([first]);
    expectShownAsSkipped(room, first, backAt);
  });

  it("when a later player's phone is offline when the previous speaker finishes", () => {
    const { room } = roomInWordCheck();
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    const order = hostGameView(room, cluesStart).view.clueOrder;
    const first = order[0];
    const second = order[1];
    if (first === undefined || second === undefined) throw new Error("expected clue order");

    room.setConnected(second, false, cluesStart + 100);
    act(room, first, { type: "done" }, cluesStart + 200);

    // Second player reconnects while the third player is speaking.
    const backAt = cluesStart + 500;
    room.setConnected(second, true, backAt);

    const { roomView: hostRoom, view: hostView } = hostGameView(room, backAt);
    expect(hostView.doneSpeakerIds).toEqual([first]);
    expect(hostView.skippedSpeakerIds).toEqual([second]);

    const clock = { now: () => backAt };
    render(
      <Host
        view={hostView}
        room={hostRoom}
        deadline={hostRoom.game?.deadline ?? null}
        timerStartedAt={hostRoom.game?.timerStartedAt ?? null}
        clock={clock}
      />,
      { wrapper: LocaleProvider },
    );
    expect(screen.getByText("Done")).toBeTruthy();
    expect(screen.getByText("Skipped")).toBeTruthy();
    cleanup();

    // First player still sees "Your clue is in"; second player sees "Your turn was skipped".
    const firstPhone = playerGameView(room, first, backAt);
    expect(firstPhone.view.myTurnSkipped).toBe(false);
    render(
      <Phone
        view={firstPhone.view}
        room={firstPhone.roomView}
        deadline={null}
        timerStartedAt={null}
        clock={clock}
        send={() => undefined}
        stage={null}
      />,
      { wrapper: LocaleProvider },
    );
    expect(screen.getByText("Your clue is in")).toBeTruthy();
    cleanup();

    const secondPhone = playerGameView(room, second, backAt);
    expect(secondPhone.view.myTurnSkipped).toBe(true);
    render(
      <Phone
        view={secondPhone.view}
        room={secondPhone.roomView}
        deadline={null}
        timerStartedAt={null}
        clock={clock}
        send={() => undefined}
        stage={null}
      />,
      { wrapper: LocaleProvider },
    );
    expect(screen.getByText("Your turn was skipped")).toBeTruthy();
    expect(screen.queryByText("Your clue is in")).toBeNull();
  });

  it("resets skipped turns on lap 2 so a reconnected player gets their lap 2 turn", () => {
    const { room, vip } = roomInWordCheck();
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    // Skip player 1 in lap 1; players 2, 3, 4 speak.
    const first = hostGameView(room, cluesStart).view.currentSpeakerId;
    if (first === null) throw new Error("expected speaker");
    room.handle({ kind: "player", playerId: vip }, { t: "skip-phase" }, cluesStart + 100);
    expect(hostGameView(room, cluesStart + 100).view.skippedSpeakerIds).toEqual([first]);

    let now = cluesStart + 200;
    while (hostGameView(room, now).view.clueLap?.number === 1) {
      const speaker = hostGameView(room, now).view.currentSpeakerId;
      if (speaker === null) throw new Error("expected speaker");
      act(room, speaker, { type: "done" }, now);
      now += 100;
    }

    const lapTwoHost = hostGameView(room, now).view;
    expect(lapTwoHost.clueLap).toEqual({ number: 2, count: 2 });
    expect(lapTwoHost.skippedSpeakerIds).toEqual([]);
    expect(playerGameView(room, first, now).view.myTurnSkipped).toBe(false);
  });

  it("reveals nothing secret when either the imposter or a crew member is skipped", () => {
    const { room, vip, ids } = roomInWordCheck();
    const cluesStart = room.nextDeadline() ?? 0;
    room.tick(cluesStart);

    const imposterId = ids.find((id) => playerGameView(room, id, cluesStart).view.role === "imposter");
    if (imposterId === undefined) throw new Error("expected an imposter");
    const imposterWord = playerGameView(room, imposterId, cluesStart).view.word;
    const crewId = ids.find((id) => id !== imposterId);
    if (crewId === undefined) throw new Error("expected a crew member");
    const crewWord = playerGameView(room, crewId, cluesStart).view.word;
    if (imposterWord === null || crewWord === null) throw new Error("expected words");

    // Advance until it is the imposter's turn, then skip the imposter.
    let now = cluesStart + 100;
    while (hostGameView(room, now).view.currentSpeakerId !== imposterId) {
      const speaker = hostGameView(room, now).view.currentSpeakerId;
      if (speaker === null) throw new Error("expected speaker");
      act(room, speaker, { type: "done" }, now);
      now += 100;
    }
    room.handle({ kind: "player", playerId: vip }, { t: "skip-phase" }, now);

    const host = hostGameView(room, now).view;
    expect(host.skippedSpeakerIds).toContain(imposterId);
    expect(host.imposterId).toBeNull();
    expect(JSON.stringify(host)).not.toContain(imposterWord);
    expect(JSON.stringify(host)).not.toContain(crewWord);

    for (const id of ids) {
      if (id === imposterId) continue;
      const view = playerGameView(room, id, now).view;
      expect(view.imposterId).toBeNull();
      expect(JSON.stringify(view)).not.toContain(imposterWord);
    }
  });

  it("renders gender-neutral Hebrew skipped copy on TV, no-TV stage and phone", () => {
    window.localStorage.setItem("opg:locale", "he");
    try {
      const { room, vip } = roomInWordCheck();
      const cluesStart = room.nextDeadline() ?? 0;
      room.tick(cluesStart);

      const first = hostGameView(room, cluesStart).view.currentSpeakerId;
      if (first === null) throw new Error("expected a speaker");
      room.handle({ kind: "player", playerId: vip }, { t: "skip-phase" }, cluesStart + 500);

      const { roomView: hostRoom, view: hostView } = hostGameView(room, cluesStart + 500);
      const clock = { now: () => cluesStart + 500 };

      render(
        <Host
          view={hostView}
          room={hostRoom}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
        />,
        { wrapper: LocaleProvider },
      );
      expect(screen.getByText("דילוג")).toBeTruthy();
      expect(screen.queryByText("הרמז נאמר")).toBeNull();
      cleanup();

      render(<StageClues view={hostView} players={hostRoom.players} />, { wrapper: LocaleProvider });
      expect(screen.getByRole("img", { name: "דילוג" })).toBeTruthy();
      cleanup();

      const { roomView: phoneRoom, view: phoneView } = playerGameView(room, first, cluesStart + 500);
      render(
        <Phone
          view={phoneView}
          room={phoneRoom}
          deadline={null}
          timerStartedAt={null}
          clock={clock}
          send={() => undefined}
          stage={null}
        />,
        { wrapper: LocaleProvider },
      );
      expect(screen.getByText("התור שלכם עבר בלי רמז")).toBeTruthy();
      expect(screen.queryByText("הרמז שלכם מגיע")).toBeNull();
    } finally {
      window.localStorage.removeItem("opg:locale");
    }
  });
});
