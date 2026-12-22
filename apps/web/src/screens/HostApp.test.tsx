import { act, cleanup, render, screen } from "@testing-library/react";
import type { RoomView } from "@opg/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundProvider } from "@opg/ui";
import { LocaleProvider } from "@opg/i18n";
import type { CueHandle, CueId, MusicId, SoundEngine, SoundStatus } from "@opg/ui";
import { FakeWebSocket, lastSocket, resetFakeSockets } from "./fixtures/socket";
import {
  FakeWakeLockSentinel,
  restoreWakeLock,
  stubWakeLock,
} from "./fixtures/wakeLock";
import {
  makeHostView,
  makePlayer,
  makePlayerView,
  makeResult,
} from "./fixtures/room";
import { realOrNahPreviews } from "@opg/game-real-or-nah/ui";
import { HostApp } from "./HostApp";

class FakeEngine implements SoundEngine {
  readonly cues: CueId[] = [];
  readonly musicCalls: (MusicId | null)[] = [];

  status(): SoundStatus {
    return "running";
  }

  subscribe(): () => void {
    return () => {
      /* status never changes */
    };
  }

  unlock(): void {
    /* nothing to resume */
  }

  setMuted(): void {
    /* nothing to mute */
  }

  preload(): void {
    /* no samples */
  }

  play(cue: CueId): CueHandle {
    this.cues.push(cue);
    return {
      stop() {
        /* nothing is playing */
      },
    };
  }

  playMusic(id: MusicId | null): void {
    this.musicCalls.push(id);
  }

  stopAll(): void {
    /* nothing is playing */
  }
}

function renderHost(engine: SoundEngine, code = "BKTZ") {
  return render(
    <LocaleProvider>
      <SoundProvider engine={engine}>
        <HostApp code={code} />
      </SoundProvider>
    </LocaleProvider>,
  );
}

function connectHost(): FakeWebSocket {
  const socket = lastSocket();
  act(() => socket.open());
  act(() => socket.receive({ t: "welcome", role: "host" }));
  return socket;
}

function showState(socket: FakeWebSocket, view: RoomView) {
  act(() => socket.receive({ t: "state", view }));
}

beforeEach(() => {
  resetFakeSockets();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  restoreWakeLock();
});


/** Music claims reach the engine on a microtask, so same-commit changes coalesce. */
async function flushMusicClaims(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function stubRoomInfo(exists: boolean): void {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () =>
      exists
        ? Response.json({
            code: "BKTZ",
            exists: true,
            locked: false,
            inGame: false,
            playerCount: 1,
            joinable: true,
          })
        : Response.json({ error: "not-found" }, { status: 404 }),
    ),
  );
}

describe("HostApp", () => {
  it("explains that the room is hosted elsewhere when there is no host token", async () => {
    stubRoomInfo(true);
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    expect(
      await screen.findByText("This room is hosted on another screen"),
    ).toBeTruthy();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("says the room does not exist, not that another screen has it, for an unknown code", async () => {
    stubRoomInfo(false);
    render(
      <LocaleProvider>
        <HostApp code="ZZZZ" />
      </LocaleProvider>,
    );
    expect(await screen.findByText("This room doesn't exist")).toBeTruthy();
    expect(screen.queryByText("This room is hosted on another screen")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to the start screen" }).className).toBe(
      "opg-link",
    );
  });

  it("says storage is blocked, not that another screen has the room", () => {
    // Safari private mode and a cleared profile both make getItem throw. Folding that into
    // "no token" told a host their own room was open somewhere else, with no way back.
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    expect(screen.getByText("Local storage is blocked")).toBeTruthy();
    expect(
      screen.queryByText("This room is hosted on another screen"),
    ).toBeNull();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("explains the same when the host token is rejected", async () => {
    stubRoomInfo(true);
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    act(() =>
      socket.receive({
        t: "error",
        code: "host-token-invalid",
        message: "no",
      }),
    );
    expect(
      await screen.findByText("This room is hosted on another screen"),
    ).toBeTruthy();
  });

  it("shows the connecting copy until the first view arrives", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    connectHost();
    expect(screen.getByText("Connecting…")).toBeTruthy();
    expect(screen.getByText("Finding the room.")).toBeTruthy();
  });

  it("shows the lobby for the join lobby screen", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const { container } = render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView());
    expect(screen.getByText("Who's here")).toBeTruthy();
    expect(screen.getByText("BKTZ")).toBeTruthy();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("shows the game picker for the pick lobby screen", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView({ lobbyScreen: "pick" }));
    expect(screen.getByText("is picking a game")).toBeTruthy();
  });

  it("shows final scores for the results lobby screen", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const players = [
      makePlayer({ id: "p1", name: "Priya", isVip: true, crowns: 1 }),
      makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    ];
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(
      socket,
      makeHostView({
        lobbyScreen: "results",
        players,
        lastResult: makeResult({
          scores: { p1: 10, p2: 30 },
          winnerIds: ["p2"],
        }),
      }),
    );
    expect(screen.getByText("Sam wins the crown!")).toBeTruthy();
  });

  it("shows the starting copy while the room starts a game", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView({ phase: "starting" }));
    expect(screen.getByText("Starting Imposter…")).toBeTruthy();
  });

  it("shows the game stage when a game is running", async () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    const preview = realOrNahPreviews.find((p) => p.surface === "host");
    if (!preview) throw new Error("missing host preview");
    showState(
      socket,
      makeHostView({
        phase: "in-game",
        game: {
          id: "real-or-nah",
          view: preview.view,
          stage: null,
          canReact: false,
          deadline: null,
          timerStartedAt: null,
        },
      }),
    );
    expect(await screen.findByText(/went to war against/)).toBeTruthy();
  });

  it("puts a reaction in the header with its sender's avatar, and pops once", async () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const engine = new FakeEngine();
    renderHost(engine);
    const socket = connectHost();
    const preview = realOrNahPreviews.find((p) => p.surface === "host");
    showState(
      socket,
      makeHostView({
        phase: "in-game",
        game: {
          id: "real-or-nah",
          view: preview?.view,
          stage: null,
          canReact: true,
          deadline: null,
          timerStartedAt: null,
        },
      }),
    );
    await screen.findByText(/went to war against/);
    const before = engine.cues.filter((cue) => cue === "pop").length;
    act(() => socket.receive({ t: "reaction", playerId: "p1", reaction: "haha" }));
    expect(screen.getByTestId("reaction-stamp").querySelector('[data-reaction="haha"]')).not.toBeNull();
    expect(engine.cues.filter((cue) => cue === "pop")).toHaveLength(before + 1);
  });

  it("explains when the room picked a game this screen cannot show", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(
      socket,
      makeHostView({
        phase: "in-game",
        game: {
          id: "no-such-game",
          view: {},
          stage: null,
          canReact: false,
          deadline: null,
          timerStartedAt: null,
        },
      }),
    );
    expect(screen.getByText("Game not found")).toBeTruthy();
  });

  it("reports a reconnect when the socket drops mid-game", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    act(() => socket.serverClose());
    expect(screen.getByText("Connecting…")).toBeTruthy();
    expect(screen.getByText("Reconnecting to the room.")).toBeTruthy();
  });

  it("keeps the board and overlays a reconnect when the socket drops mid-game", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const { container } = render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView());
    act(() => socket.serverClose());
    expect(screen.getByText("Grab your phone!")).toBeTruthy();
    expect(screen.getByText("Reconnecting…")).toBeTruthy();
    const overlay = container.querySelector("output");
    expect(overlay).not.toBeNull();
    expect(overlay?.getAttribute("aria-live")).toBe("polite");
  });

  it("drops the reconnect overlay once a fresh state arrives on an open socket", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView());
    act(() => socket.serverClose());
    expect(screen.getByText("Reconnecting…")).toBeTruthy();
    act(() => socket.open());
    showState(socket, makeHostView());
    expect(screen.queryByText("Reconnecting…")).toBeNull();
  });

  it("shows no reconnect overlay while the socket stays open", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const { container } = render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView());
    expect(screen.queryByText("Reconnecting…")).toBeNull();
    expect(container.querySelector("output")).toBeNull();
  });

  it("keeps connecting when a frame that is not a host view arrives", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makePlayerView());
    expect(screen.getByText("Finding the room.")).toBeTruthy();
  });

  it("keeps the screen awake while hosting", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const request = vi.fn<() => Promise<FakeWakeLockSentinel>>(() =>
      Promise.resolve(new FakeWakeLockSentinel()),
    );
    stubWakeLock(request);
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView());
    expect(request).toHaveBeenCalledWith("screen");
  });

  it("claims the lobby music for the join and pick screens", async () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const engine = new FakeEngine();
    renderHost(engine);
    const socket = connectHost();
    showState(socket, makeHostView({ lobbyScreen: "join" }));
    await flushMusicClaims();
    expect(engine.musicCalls).toEqual(["lobby"]);
    showState(socket, makeHostView({ lobbyScreen: "pick" }));
    await flushMusicClaims();
    expect(engine.musicCalls).toEqual(["lobby"]);
  });

  it("drops the music while starting and in-game", async () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const engine = new FakeEngine();
    renderHost(engine);
    const socket = connectHost();
    showState(socket, makeHostView());
    await flushMusicClaims();
    expect(engine.musicCalls).toEqual(["lobby"]);
    showState(socket, makeHostView({ phase: "starting" }));
    await flushMusicClaims();
    expect(engine.musicCalls).toEqual(["lobby", null]);
  });

  it("plays the start stinger on a live phase change to starting, not on mount", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const engine = new FakeEngine();
    renderHost(engine);
    const socket = connectHost();
    showState(socket, makeHostView({ phase: "starting" }));
    expect(engine.cues).not.toContain("jingle-start");
    showState(socket, makeHostView());
    showState(socket, makeHostView({ phase: "starting" }));
    expect(engine.cues).toContain("jingle-start");
  });

  it("plays a whoosh on a live screen change but not on the first screen shown", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    const engine = new FakeEngine();
    renderHost(engine);
    const socket = connectHost();
    showState(socket, makeHostView({ lobbyScreen: "join" }));
    expect(engine.cues).not.toContain("whoosh");
    showState(socket, makeHostView({ lobbyScreen: "pick" }));
    expect(engine.cues).toContain("whoosh");
  });

  it("renders in Hebrew", () => {
    localStorage.setItem("opg:host:BKTZ", "tok");
    localStorage.setItem("opg:locale", "he");
    render(
      <LocaleProvider>
        <HostApp code="BKTZ" />
      </LocaleProvider>,
    );
    const socket = connectHost();
    showState(socket, makeHostView({ phase: "starting" }));
    expect(screen.getByText("מתחילים את מתחזה…")).toBeTruthy();
    expect(screen.getByText("תתכוננו. הסיבוב הראשון בדרך.")).toBeTruthy();
  });
});
