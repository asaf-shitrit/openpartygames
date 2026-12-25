import type {
  ClientMessage,
  HostRoomView,
  PlayerRoomView,
  ServerMessage,
} from "@opg/protocol";
import type {
  AnyGame,
  Caller,
  ContentKind,
  ContentSource,
  GameContent,
  PackMeta,
  RoomSnapshot,
  WordPair,
} from "@opg/sdk";
import { mergeContent } from "@opg/sdk";
import { GAMES } from "../games";
import {
  RoomHub,
  type HubSocket,
  type HubSockets,
  type HubStorage,
  type SavedRoom,
} from "../room-hub";
import type { MatchStats } from "../stats";

export const WORD_PACK: PackMeta = {
  id: "starter",
  name: "Starter",
  kind: "word-pairs",
  rating: "family",
  language: "en",
  itemCount: 2,
};

/** The seat fields the tests assert on. */
export interface StoredPlayer {
  name: string;
  connected: boolean;
}

/** The snapshot payload fields the tests assert on. */
export interface StoredRoom {
  code: string;
  phase: string;
  players: StoredPlayer[];
  hostConnected?: boolean;
  /** The running game's engine state, when a game is on. `words` is Imposter's. */
  game?: { state: { phase: string; words?: WordPair[] } } | null;
  emptySince?: number | null;
}

/** Decodes the engine state the hub persists inside the opaque snapshot. */
export function storedRoom(
  snapshot: RoomSnapshot | undefined,
): StoredRoom | undefined {
  if (!snapshot) return undefined;
  try {
    // `data` is the JSON-encoded engine state written by RoomCore.snapshot().
    const parsed: StoredRoom = JSON.parse(snapshot.data);
    return parsed;
  } catch {
    return undefined;
  }
}

/** A socket that records everything the hub sends it. */
export class FakeSocket implements HubSocket {
  readonly sent: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
  private current: Caller = { kind: "anonymous" };
  private lastHeard: number;

  constructor(
    private readonly registry?: FakeSockets,
    private readonly opened = 0,
  ) {
    this.lastHeard = opened;
  }

  openedAt(): number {
    return this.opened;
  }

  heardAt(): number {
    return this.lastHeard;
  }

  heard(at: number): void {
    this.lastHeard = at;
  }

  wasClosed(): boolean {
    return this.closed !== null;
  }

  send(message: ServerMessage): void {
    this.sent.push(message);
  }

  close(code: number, reason: string): void {
    this.closed = { code, reason };
    // The runtime drops a closed socket from getWebSockets() once the client has answered.
    if (this.registry?.clientsAnswerClose) this.registry.remove(this);
  }

  caller(): Caller {
    return this.current;
  }

  setCaller(caller: Caller): void {
    this.current = caller;
  }

  welcome(): Extract<ServerMessage, { t: "welcome" }> | undefined {
    let found: Extract<ServerMessage, { t: "welcome" }> | undefined;
    for (const message of this.sent) {
      if (message.t === "welcome") found = message;
    }
    return found;
  }

  wasKicked(): boolean {
    return this.sent.some((m) => m.t === "kicked");
  }

  lastHostView(): HostRoomView | undefined {
    let found: HostRoomView | undefined;
    for (const view of this.views()) {
      if (view.role === "host") found = view;
    }
    return found;
  }

  lastPlayerView(): PlayerRoomView | undefined {
    let found: PlayerRoomView | undefined;
    for (const view of this.views()) {
      if (view.role === "player") found = view;
    }
    return found;
  }

  clearSent(): void {
    this.sent.length = 0;
  }

  private views(): (HostRoomView | PlayerRoomView)[] {
    return this.sent.flatMap((m) => (m.t === "state" ? [m.view] : []));
  }
}

/** Player id from this socket's own welcome, or null when it never joined. */
export function welcomedPlayerId(socket: FakeSocket): string | null {
  const welcome = socket.welcome();
  return welcome?.role === "player" ? welcome.playerId : null;
}

/** Player token from this socket's own welcome, for reconnecting a second socket. */
export function welcomedToken(socket: FakeSocket): string | null {
  const welcome = socket.welcome();
  return welcome?.role === "player" ? welcome.token : null;
}

export function connectedIn(
  view: HostRoomView | undefined,
  playerId: string,
): boolean {
  return view?.players.find((p) => p.id === playerId)?.connected === true;
}

export class FakeSockets implements HubSockets {
  readonly held: HubSocket[] = [];
  /** False for clients that ignore a close, whose sockets the runtime goes on listing. */
  clientsAnswerClose = true;

  all(): HubSocket[] {
    return [...this.held];
  }

  add(socket: HubSocket): void {
    this.held.push(socket);
  }

  remove(socket: HubSocket): void {
    const index = this.held.indexOf(socket);
    if (index >= 0) this.held.splice(index, 1);
  }
}

export class FakeStorage implements HubStorage {
  stored: SavedRoom | undefined;
  graceUntil: number | undefined;
  readonly alarms: number[] = [];
  /** The alarm still armed: like the platform, deleteAll() leaves it alone. */
  alarmAt: number | undefined;
  deletions = 0;
  /** Alarms the platform refuses before it accepts one: a test can break the very first. */
  alarmFailures = 0;
  /** Counted, not just kept: a write per frame is the cost a flood is trying to run up. */
  writes = 0;

  constructor(stored?: SavedRoom) {
    this.stored = stored;
  }

  async get(): Promise<SavedRoom | undefined> {
    return this.stored;
  }

  async put(snapshot: SavedRoom): Promise<void> {
    this.stored = snapshot;
    this.writes += 1;
  }

  async getGraceUntil(): Promise<number | undefined> {
    return this.graceUntil;
  }

  async setGraceUntil(at: number | null): Promise<void> {
    this.graceUntil = at ?? undefined;
  }

  async deleteAll(): Promise<void> {
    this.stored = undefined;
    this.graceUntil = undefined;
    this.deletions += 1;
  }

  async setAlarm(at: number): Promise<void> {
    if (this.alarmFailures > 0) {
      this.alarmFailures -= 1;
      throw new Error("alarm unavailable");
    }
    this.alarms.push(at);
    this.alarmAt = at;
  }

  async deleteAlarm(): Promise<void> {
    this.alarmAt = undefined;
  }
}

/** One content load a test is holding open, to be finished in whatever order it likes. */
export interface HeldLoad {
  arrive(wordPairs: WordPair[]): void;
  fail(): void;
}

/** In-memory content: one family word-pairs pack, switchable to fail. */
export class FakeContent implements ContentSource {
  packs: PackMeta[] = [WORD_PACK];
  wordPairs: WordPair[] = [
    { crew: "giraffe", decoy: "zebra" },
    { crew: "otter", decoy: "seal" },
  ];
  loadCalls = 0;
  catalogReads = 0;
  catalogFails = false;
  contentFails = false;
  /**
   * Runs while the load is still outstanding, which is the only moment the room is saved
   * as "starting". Tests use it to photograph that snapshot, the one a deploy would restore.
   */
  onLoad: (() => void) | null = null;
  /** While true, every load waits in `held` until the test finishes it. */
  holding = false;
  readonly held: HeldLoad[] = [];

  async listPacks(): Promise<PackMeta[]> {
    this.catalogReads += 1;
    if (this.catalogFails) throw new Error("catalog unavailable");
    return this.packs;
  }

  async loadContent(kind: ContentKind): Promise<GameContent> {
    this.loadCalls += 1;
    this.onLoad?.();
    if (this.contentFails) throw new Error("content unavailable");
    const items = this.holding ? await this.hold() : this.wordPairs;
    return mergeContent(kind, [{ kind: "word-pairs", items }]);
  }

  private hold(): Promise<WordPair[]> {
    return new Promise((resolve, reject) => {
      this.held.push({
        arrive: resolve,
        fail: () => reject(new Error("content unavailable")),
      });
    });
  }
}

export class FakeClock {
  private time: number;

  constructor(start: number) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  advance(ms: number): void {
    this.time += ms;
  }
}

export class FakeStats {
  readonly recorded: MatchStats[] = [];
  fails = false;

  async record(stats: MatchStats): Promise<void> {
    if (this.fails) throw new Error("stats unavailable");
    this.recorded.push(stats);
  }
}

export interface HubHarness {
  hub: RoomHub;
  clock: FakeClock;
  storage: FakeStorage;
  sockets: FakeSockets;
  content: FakeContent;
  stats: FakeStats;
}

/** A hub wired to in-memory fakes, exactly like the Durable Object adapter wires Cloudflare. */
export function makeHub(snapshot?: SavedRoom): HubHarness {
  const clock = new FakeClock(1_700_000_000_000);
  const storage = new FakeStorage(snapshot);
  const sockets = new FakeSockets();
  const content = new FakeContent();
  const stats = new FakeStats();
  let tokens = 0;
  const hub = new RoomHub(
    {
      games: GAMES,
      content,
      storage,
      sockets,
      stats,
      now: () => clock.now(),
      newToken: () => `t${++tokens}`,
      seed: () => 42,
    },
    snapshot,
  );
  return { hub, clock, storage, sockets, content, stats };
}

/**
 * The same room in a fresh process: a new hub over the same storage and clock, with none of the
 * old one's memory and none of its sockets, as after a deploy, a crash or an eviction. A deploy
 * can also change which games the build has.
 */
export function restartHub(
  previous: HubHarness,
  games: AnyGame[] = GAMES,
): HubHarness {
  return reviveHub(previous, new FakeSockets(), games);
}

/** The same room woken from hibernation: its memory is gone, its sockets are still open. */
export function wakeHub(previous: HubHarness): HubHarness {
  return reviveHub(previous, previous.sockets);
}

function reviveHub(
  previous: HubHarness,
  sockets: FakeSockets,
  games: AnyGame[] = GAMES,
): HubHarness {
  let tokens = 1000;
  const hub = new RoomHub(
    {
      games,
      content: previous.content,
      storage: previous.storage,
      sockets,
      stats: previous.stats,
      now: () => previous.clock.now(),
      newToken: () => `r${++tokens}`,
      seed: () => 42,
    },
    previous.storage.stored,
  );
  return { ...previous, hub, sockets };
}

/** Accepts a new socket the way the Durable Object adapter does. */
export function accept(harness: HubHarness): FakeSocket {
  const socket = new FakeSocket(harness.sockets, harness.clock.now());
  harness.hub.accept(socket);
  return socket;
}

/** Sends one client message through the hub and waits for the effects to finish. */
export function send(
  hub: RoomHub,
  socket: FakeSocket,
  message: ClientMessage,
): Promise<void> {
  return hub.message(socket, JSON.stringify(message));
}

/** Host socket that has said hello, so it receives broadcasts. */
export async function connectHost(
  harness: HubHarness,
  hostToken = "host-token",
): Promise<FakeSocket> {
  const host = accept(harness);
  await send(harness.hub, host, { t: "host-hello", hostToken });
  return host;
}

/** Joins a new player and returns its socket. */
export async function joinPlayer(
  harness: HubHarness,
  name: string,
): Promise<FakeSocket> {
  const player = accept(harness);
  await send(harness.hub, player, { t: "join", name });
  return player;
}

/** The client went away: the runtime drops the socket, then tells the hub. */
export async function disconnect(
  harness: HubHarness,
  socket: FakeSocket,
): Promise<void> {
  harness.sockets.remove(socket);
  await harness.hub.close(socket);
}
