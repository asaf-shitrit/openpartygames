import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ROOM_OPTIONS } from "@opg/protocol";
import type { RoomView } from "@opg/protocol";
import { connectRoom, roomExistsOnServer, useRoomSocket } from "./useRoomSocket";
import type { ConnectionEvents } from "./useRoomSocket";

type Listener = (event: Event) => void;

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  readonly sent: string[] = [];
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close");
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open");
  }

  serverClose(reason = ""): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close", new CloseEvent("close", { reason }));
  }

  receive(data: string): void {
    this.emit("message", new MessageEvent("message", { data }));
  }

  private emit(type: string, event: Event = new Event(type)): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error("no socket was opened");
  return socket;
}

function testView(): RoomView {
  return {
    role: "player",
    you: "p1",
    code: "BKTZ",
    sharedScreen: true,
    hostConnected: true,
    contentLanguage: "en",
    options: DEFAULT_ROOM_OPTIONS,
    phase: "lobby",
    lobbyScreen: "join",
    players: [],
    vipId: null,
    locked: false,
    games: [],
    selectedGameId: "",
    packs: [],
    lastResult: null,
    game: null,
    serverNow: 0,
  };
}

function stubRoomInfoStatus(status: number): void {
  const body =
    status === 200
      ? {
          code: "BKTZ",
          exists: true,
          locked: false,
          inGame: false,
          playerCount: 1,
          joinable: true,
        }
      : { error: status === 404 ? "not-found" : "internal" };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => Response.json(body, { status })),
  );
}

/** Lets the room-exists probe's promise chain settle under fake timers. */
async function flushProbe(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

/** Closes the newest socket before it opens, the way a 404 upgrade looks to the browser. */
function failNextConnect(delay: number): void {
  act(() => lastSocket().serverClose());
  act(() => {
    vi.advanceTimersByTime(delay);
  });
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  stubRoomInfoStatus(200);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useRoomSocket", () => {
  it("sends host-hello once open for the host role", () => {
    renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "host", hostToken: "host-tok" }),
    );
    const socket = lastSocket();
    expect(socket.url).toContain("/ws/BKTZ");
    act(() => socket.open());
    expect(socket.sent).toEqual([
      JSON.stringify({ t: "host-hello", hostToken: "host-tok" }),
    ]);
  });

  it("joins with a stored player token", () => {
    localStorage.setItem("opg:player:BKTZ", "stored-tok");
    renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    const socket = lastSocket();
    act(() => socket.open());
    expect(socket.sent).toEqual([
      JSON.stringify({ t: "join", name: "", token: "stored-tok" }),
    ]);
  });

  it("joins with the provided name when there is no token", () => {
    renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player", name: "Priya" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    expect(socket.sent).toEqual([JSON.stringify({ t: "join", name: "Priya" })]);
  });

  it("stores the token and player id from a player welcome", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    act(() =>
      socket.receive(
        JSON.stringify({
          t: "welcome",
          role: "player",
          playerId: "p1",
          token: "fresh-tok",
        }),
      ),
    );
    expect(result.current.playerId).toBe("p1");
    expect(localStorage.getItem("opg:player:BKTZ")).toBe("fresh-tok");
  });

  it("updates the view on state and clears it on error", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    const view = testView();
    act(() => socket.receive(JSON.stringify({ t: "state", view })));
    expect(result.current.view).toEqual(view);
    act(() =>
      socket.receive(
        JSON.stringify({ t: "error", code: "name-taken", message: "taken" }),
      ),
    );
    expect(result.current.lastError).toEqual({
      code: "name-taken",
      message: "taken",
    });
  });

  it("samples the clock offset when a state frame arrives", () => {
    vi.setSystemTime(1_000_000);
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    act(() =>
      socket.receive(
        JSON.stringify({
          t: "state",
          view: { ...testView(), serverNow: 1_005_000 },
        }),
      ),
    );
    expect(result.current.clock.now()).toBe(1_005_000);
  });

  it("does not lower the offset when a later sample is smaller", () => {
    vi.setSystemTime(1_000_000);
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    act(() =>
      socket.receive(
        JSON.stringify({
          t: "state",
          view: { ...testView(), serverNow: 1_005_000 },
        }),
      ),
    );
    vi.setSystemTime(1_000_500);
    act(() =>
      socket.receive(
        JSON.stringify({
          t: "state",
          view: { ...testView(), serverNow: 1_005_200 },
        }),
      ),
    );
    // The biased second sample (4700ms) must not beat the first (5000ms).
    expect(result.current.clock.now()).toBe(1_005_500);
  });

  it("starts a fresh offset estimate after a reconnect", () => {
    vi.setSystemTime(1_000_000);
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    act(() => lastSocket().open());
    act(() =>
      lastSocket().receive(
        JSON.stringify({
          t: "state",
          view: { ...testView(), serverNow: 1_005_000 },
        }),
      ),
    );
    act(() => lastSocket().serverClose());
    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => lastSocket().open());
    // Until the new socket's first frame, the old estimate still applies.
    expect(result.current.clock.now() - Date.now()).toBe(5_000);
    act(() =>
      lastSocket().receive(
        JSON.stringify({
          t: "state",
          view: { ...testView(), serverNow: Date.now() + 1_000 },
        }),
      ),
    );
    expect(result.current.clock.now() - Date.now()).toBe(1_000);
  });

  it("ignores malformed frames instead of throwing", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    act(() => socket.receive("not json"));
    act(() => socket.receive(JSON.stringify({ t: "nope" })));
    act(() => socket.receive(JSON.stringify({ t: "state", view: null })));
    expect(result.current.view).toBeNull();
    expect(result.current.lastError).toBeNull();
  });

  it("marks kicked and closes the connection", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    act(() => socket.receive(JSON.stringify({ t: "kicked" })));
    expect(result.current.kicked).toBe(true);
    expect(result.current.status).toBe("closed");
  });

  it("sends a ping every 25 seconds while open", () => {
    renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    const socket = lastSocket();
    act(() => socket.open());
    act(() => {
      vi.advanceTimersByTime(25_000);
    });
    expect(socket.sent).toContain("ping");
  });

  it("pings at once when the page is looked at again, and not when it is hidden", () => {
    const { unmount } = renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    const socket = lastSocket();
    act(() => socket.open());
    const pings = () => socket.sent.filter((frame) => frame === "ping").length;
    const visibility = vi.spyOn(document, "visibilityState", "get");

    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pings()).toBe(0);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pings()).toBe(1);

    unmount();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pings()).toBe(1);
    visibility.mockRestore();
  });

  it("comes back at the usual pace when the room took it for gone", () => {
    renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose("silent"));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it("reconnects with backoff capped at 5 seconds", () => {
    renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    act(() => lastSocket().open());
    expect(FakeWebSocket.instances).toHaveLength(1);

    const delays = [500, 1000, 2000, 4000, 5000, 5000];
    let opened = 1;
    for (const delay of delays) {
      act(() => lastSocket().serverClose());
      act(() => {
        vi.advanceTimersByTime(delay - 1);
      });
      expect(FakeWebSocket.instances).toHaveLength(opened);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      opened += 1;
      expect(FakeWebSocket.instances).toHaveLength(opened);
    }
  });

  it("waits the longest retry when its socket made way for a newer one", () => {
    renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose("crowded"));
    act(() => {
      vi.advanceTimersByTime(4_999);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it("only sends messages once the socket is open", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => result.current.send({ t: "skip-phase" }));
    expect(socket.sent).toEqual([]);
    act(() => socket.open());
    expect(socket.sent).toContain(JSON.stringify({ t: "skip-phase" }));
  });

  it("delivers a tap made while the socket was down, once the next one opens", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose());
    const action = { t: "game-action", action: { type: "vote", target: "p2" } } as const;
    act(() => result.current.send(action));

    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => lastSocket().open());
    expect(lastSocket().sent).toContain(JSON.stringify(action));
  });

  it("keeps one slot per kind, so a changed mind is not replayed twice", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose());
    act(() =>
      result.current.send({ t: "game-action", action: { type: "vote", target: "p2" } }),
    );
    act(() =>
      result.current.send({ t: "game-action", action: { type: "vote", target: "p3" } }),
    );
    // A different kind of action is a different decision, so it keeps its own slot.
    act(() =>
      result.current.send({ t: "game-action", action: { type: "done" } }),
    );

    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => lastSocket().open());
    const actions = lastSocket().sent.filter((s) => s.includes("game-action"));
    expect(actions).toEqual([
      JSON.stringify({ t: "game-action", action: { type: "vote", target: "p3" } }),
      JSON.stringify({ t: "game-action", action: { type: "done" } }),
    ]);
  });

  it("drops a tap the outage outlived rather than firing it into the next round", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose());
    act(() =>
      result.current.send({ t: "game-action", action: { type: "vote", target: "p2" } }),
    );

    // Thirty seconds of dead air: the round this vote belonged to is long gone.
    for (let i = 0; i < 10; i++) {
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      act(() => lastSocket().serverClose());
    }
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    act(() => lastSocket().open());
    expect(lastSocket().sent.some((s) => s.includes("game-action"))).toBe(false);
  });

  it("does not buffer a join, which the next socket sends for itself", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose());
    act(() => result.current.join("Priya"));

    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => lastSocket().open());
    const joins = lastSocket().sent.filter((s) => s.includes('"join"'));
    expect(joins).toEqual([JSON.stringify({ t: "join", name: "Priya" })]);
  });

  it("holds the reactions that arrive, and drops a malformed one", () => {
    const { result } = renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    act(() => lastSocket().open());
    act(() => lastSocket().receive(JSON.stringify({ t: "reaction", playerId: "p2", reaction: "clap" })));
    act(() => lastSocket().receive(JSON.stringify({ t: "reaction", playerId: "p2", reaction: "boo" })));
    expect(result.current.reactions).toMatchObject([{ playerId: "p2", reaction: "clap" }]);
  });

  it("does not keep a reaction for the next socket: by then it is about something else", () => {
    const { result } = renderHook(() => useRoomSocket({ code: "BKTZ", role: "player" }));
    act(() => lastSocket().open());
    act(() => result.current.send({ t: "react", reaction: "haha" }));
    expect(lastSocket().sent).toContain(JSON.stringify({ t: "react", reaction: "haha" }));
    act(() => lastSocket().serverClose());
    act(() => result.current.send({ t: "react", reaction: "sus" }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => lastSocket().open());
    expect(lastSocket().sent.some((sent) => sent.includes('"react"'))).toBe(false);
  });

  it("does nothing when disabled", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player", enabled: false }),
    );
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(result.current.status).toBe("closed");
  });
});

describe("useRoomSocket when the room is deleted", () => {
  it("stops for good when the server closes the room as idle", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    act(() => lastSocket().open());
    act(() => lastSocket().serverClose("idle"));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(result.current.gone).toBe(true);
    expect(result.current.status).toBe("closed");
    expect(result.current.lastError?.code).toBe("room-not-found");
  });

  it("stops when an open socket is told the room is gone", () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    const socket = lastSocket();
    act(() => socket.open());
    act(() =>
      socket.receive(
        JSON.stringify({
          t: "error",
          code: "room-not-found",
          message: "This room is gone.",
        }),
      ),
    );
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(result.current.gone).toBe(true);
  });

  it("asks the API after three failed connects and stops when the room is missing", async () => {
    stubRoomInfoStatus(404);
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    failNextConnect(500);
    failNextConnect(1000);
    await flushProbe();
    expect(fetch).not.toHaveBeenCalled();
    act(() => lastSocket().serverClose());
    await flushProbe();
    expect(fetch).toHaveBeenCalledWith("/api/rooms/BKTZ");
    expect(result.current.gone).toBe(true);
    expect(result.current.status).toBe("closed");
    const opened = FakeWebSocket.instances.length;
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(opened);
  });

  it("keeps retrying when the room still exists", async () => {
    const { result } = renderHook(() =>
      useRoomSocket({ code: "BKTZ", role: "player" }),
    );
    failNextConnect(500);
    failNextConnect(1000);
    failNextConnect(2000);
    await flushProbe();
    expect(fetch).toHaveBeenCalled();
    expect(result.current.gone).toBe(false);
    expect(result.current.status).toBe("reconnecting");
    expect(FakeWebSocket.instances).toHaveLength(4);
  });

  it("does not count a socket that opened before it dropped", () => {
    const roomExists = vi.fn<(code: string) => Promise<boolean>>(async () => false);
    connectRoom({
      code: "BKTZ",
      role: "player",
      hostToken: null,
      name: null,
      roomExists,
      events: {
        onStatus: vi.fn<ConnectionEvents["onStatus"]>(),
        onView: vi.fn<ConnectionEvents["onView"]>(),
        onError: vi.fn<ConnectionEvents["onError"]>(),
        onKicked: vi.fn<ConnectionEvents["onKicked"]>(),
        onGone: vi.fn<ConnectionEvents["onGone"]>(),
        onPlayer: vi.fn<ConnectionEvents["onPlayer"]>(),
        onReaction: vi.fn<ConnectionEvents["onReaction"]>(),
      },
    });
    for (const delay of [500, 1000, 2000]) {
      act(() => lastSocket().open());
      act(() => lastSocket().serverClose());
      act(() => {
        vi.advanceTimersByTime(delay);
      });
    }
    expect(roomExists).not.toHaveBeenCalled();
  });
});

describe("roomExistsOnServer", () => {
  it("is false only for a 404", async () => {
    vi.useRealTimers();
    stubRoomInfoStatus(404);
    expect(await roomExistsOnServer("BKTZ")).toBe(false);
    stubRoomInfoStatus(500);
    expect(await roomExistsOnServer("BKTZ")).toBe(true);
    stubRoomInfoStatus(200);
    expect(await roomExistsOnServer("BKTZ")).toBe(true);
  });

  it("treats a network failure as the room existing", async () => {
    vi.useRealTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        throw new TypeError("offline");
      }),
    );
    expect(await roomExistsOnServer("BKTZ")).toBe(true);
  });
});
