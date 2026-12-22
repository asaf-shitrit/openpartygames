// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PlayerRoomView, PlayerSummary } from "@opg/protocol";
import { DEFAULT_ROOM_OPTIONS } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { DoodleAction, DoodleHostView, DoodlePlayerView } from "../state";
import { doodlePhaseSchema } from "../state";
import { Phone } from "./Phone";
import { doodleBluffPreviews } from "./preview";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const CLOCK: ServerClock = { now: () => 1000 };

const PLAYERS: PlayerSummary[] = [
  { id: "maya", name: "Maya", avatar: "star", connected: true, isVip: true, crowns: 0, waitingForNextGame: false },
];

function room(): PlayerRoomView {
  return {
    role: "player",
    you: "maya",
    code: "BKTZ",
    phase: "in-game",
    lobbyScreen: "join",
    players: PLAYERS,
    vipId: "maya",
    locked: false,
    games: [],
    selectedGameId: "doodle-bluff",
    packs: [],
    lastResult: null,
    game: null,
    serverNow: 1000,
    sharedScreen: true,
    hostConnected: true,
    contentLanguage: "en",
    options: DEFAULT_ROOM_OPTIONS,
  };
}

function playerView(overrides: Partial<DoodlePlayerView> = {}): DoodlePlayerView {
  return {
    phase: "draw",
    playerCount: 3,
    myPrompts: [],
    myStrokeCounts: {},
    myDone: {},
    drawnCount: 0,
    roundNumber: 0,
    roundCount: 0,
    currentDrawingId: null,
    isArtist: false,
    doodle: null,
    myTitle: null,
    titleError: null,
    titledCount: 0,
    options: null,
    myVote: null,
    votedCount: 0,
    reveal: null,
    myPoints: null,
    totals: {},
    ...overrides,
  };
}

function stageView(overrides: Partial<DoodleHostView> = {}): DoodleHostView {
  return {
    phase: "draw",
    playerIds: ["maya"],
    drawnIds: [],
    drawnCounts: {},
    roundNumber: 0,
    roundCount: 0,
    artistId: null,
    doodle: null,
    writtenIds: [],
    votedIds: [],
    options: null,
    reveal: null,
    pointsThisRound: null,
    totals: { maya: 0 },
    gallery: null,
    ...overrides,
  };
}

function renderPhone(view: DoodlePlayerView, stage: DoodleHostView | null = null, deadline: number | null = null) {
  return render(
    <LocaleProvider>
      <Phone view={view} room={room()} deadline={deadline} timerStartedAt={null} clock={CLOCK} send={vi.fn<(action: DoodleAction) => void>()} stage={stage} />
    </LocaleProvider>,
  );
}

describe("Phone", () => {
  it("renders the draw phase", () => {
    renderPhone(playerView());
    expect(screen.getByText("Waiting for something to draw…")).toBeTruthy();
  });

  it("points at the TV when the room sends a phone no gallery", () => {
    renderPhone(playerView({ phase: "gallery" }));
    expect(screen.getByText("Look up")).toBeTruthy();
  });

  it("shows the gallery to save from on a phone beside a TV", () => {
    renderPhone(
      playerView({
        phase: "gallery",
        gallery: [{ drawingId: "maya:0", artistId: "maya", doodle: { v: 1, s: [] }, title: "a duck", shown: true, foundByCount: 1 }],
      }),
    );
    expect(screen.getByRole("button", { name: /a duck/ })).toBeTruthy();
    expect(screen.queryByText("Look up")).toBeNull();
  });

  it("shows the gallery on a phone in a no-TV room, from its stage", () => {
    const stage: DoodleHostView = {
      phase: "gallery",
      playerIds: ["maya"],
      drawnIds: [],
      drawnCounts: {},
      roundNumber: 0,
      roundCount: 0,
      artistId: null,
      doodle: null,
      writtenIds: [],
      votedIds: [],
      options: null,
      reveal: null,
      pointsThisRound: null,
      totals: { maya: 0 },
      gallery: [
        { drawingId: "maya:0", artistId: "maya", doodle: { v: 1, s: [] }, title: "a cat riding a skateboard", shown: true, foundByCount: 1 },
      ],
    };
    renderPhone(playerView({ phase: "gallery" }), stage);
    expect(screen.getByText("a cat riding a skateboard")).toBeTruthy();
  });

  it("renders in Hebrew when the locale is set", () => {
    window.localStorage.setItem("opg:locale", "he");
    renderPhone(playerView({ phase: "gallery" }));
    expect(screen.getByText("תסתכלו למעלה")).toBeTruthy();
    expect(screen.getByText("הגלריה על הטלוויזיה.")).toBeTruthy();
  });

  // Without this the phone has no clock at all, and a no-TV room has none anywhere: an
  // unsubmitted title is simply thrown away when the deadline lands.
  it.each(["draw", "title", "vote", "gallery"] as const)("shows the countdown in the %s phase", (phase) => {
    renderPhone(playerView({ phase }), null, 31000);
    expect(screen.getByLabelText("Time left 0:30")).toBeTruthy();
  });

  it("leaves the strip's timer slot empty in the reveal", () => {
    renderPhone(playerView({ phase: "reveal" }), null, 31000);
    expect(screen.queryByLabelText("Time left 0:30")).toBeNull();
  });

  // In a phones-only room these three phases carried no stage at all, so nobody could see how
  // far along the room was until the reveal.
  it("stages the room's progress above the controls in a no-TV vote", () => {
    renderPhone(playerView({ phase: "vote" }), stageView({ phase: "vote", artistId: "maya", votedIds: [] }));
    expect(screen.getByText("The room is voting")).toBeTruthy();
  });

  it("stages the room's progress above the controls in a no-TV draw", () => {
    renderPhone(playerView(), stageView({ drawnIds: ["maya"] }));
    expect(screen.getByText("1 of 1 finished")).toBeTruthy();
  });

  it("stages the room's progress above the controls in a no-TV title", () => {
    renderPhone(playerView({ phase: "title" }), stageView({ phase: "title", artistId: "maya" }));
    expect(screen.getByText("Who's written")).toBeTruthy();
  });

  it("shows no stage in a room with a shared screen", () => {
    renderPhone(playerView({ phase: "vote" }));
    expect(screen.queryByText("The room is voting")).toBeNull();
  });
});

function isPlayerView(view: DoodleHostView | DoodlePlayerView): view is DoodlePlayerView {
  return "myVote" in view;
}

function phonePreviews() {
  const previews: Array<{ label: string; view: DoodlePlayerView; room: PlayerRoomView; stage: DoodleHostView | null }> = [];
  for (const preview of doodleBluffPreviews) {
    if (preview.room.role !== "player" || !isPlayerView(preview.view)) continue;
    previews.push({ label: preview.label, view: preview.view, room: preview.room, stage: preview.stage ?? null });
  }
  return previews;
}

describe("room code in the strip", () => {
  it("has a no-TV preview for every phase", () => {
    const phases = new Set(phonePreviews().filter((preview) => !preview.room.sharedScreen).map((preview) => preview.view.phase));
    expect(phases).toEqual(new Set(doodlePhaseSchema.options));
  });

  it("shows the room code in a no-TV room and hides it on a shared screen, in every phase", () => {
    for (const { label, view, room: previewRoom, stage } of phonePreviews()) {
      render(
        <LocaleProvider>
          <Phone view={view} room={previewRoom} deadline={previewRoom.game?.deadline ?? null} timerStartedAt={previewRoom.game?.timerStartedAt ?? null} clock={{ now: () => previewRoom.serverNow }} send={vi.fn<(action: DoodleAction) => void>()} stage={stage} />
        </LocaleProvider>,
      );
      const shown = screen.queryByText(`Room ${previewRoom.code}`) !== null;
      expect({ label, shown }).toEqual({ label, shown: !previewRoom.sharedScreen });
      cleanup();
    }
  });
});
