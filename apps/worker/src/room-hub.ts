import {
  MAX_PLAYERS,
  normalizeRoomCode,
  parseClientMessage,
  ROOM_CODE_RE,
  type ContentLanguage,
  type ReactionId,
  type RoomInfoResponse,
  type RoomView,
  type ServerMessage,
} from "@opg/protocol";
import {
  createRoom,
  LEFT_PLAYER_GRACE_MS,
  restoreRoom,
  type AnyGame,
  type Caller,
  type ContentSource,
  type HandleResult,
  type PackMeta,
  type RoomCommand,
  type RoomCore,
  type RoomEffect,
  type RoomSnapshot,
} from "@opg/sdk";
import { AlarmBooking, type AlarmStorage, type Wake } from "./alarm-booking";
import { AwakeMeter, type AwakeTally } from "./awake-meter";
import { newBudget, spend, type Budget } from "./message-budget";
import { takeReaction, type ReactionTimes } from "./reaction-cooldown";
import { isSilent, nextCheck, SILENT, someoneWaits } from "./silence";
import { CROWDED, MAX_SOCKETS_PER_ROOM, MAX_SOCKETS_PER_SEAT } from "./socket-limits";
import type { MatchStats } from "./stats";

/** Snapshot key inside Durable Object storage. */
export const ROOM_KEY = "room";
/** Storage key for the end of a restored room's wait for its phones. */
export const GRACE_KEY = "graceUntil";
/** A room with no connections and no running game is deleted after this long. */
export const IDLE_MS = 2 * 60 * 60 * 1000;
/**
 * How long a room rebuilt from storage waits for its phones to come back before it counts the
 * ones with no socket as gone. A deploy drops every socket at once and phones reconnect within
 * a few seconds (their backoff tops out at 5s), so marking seats offline on the first wake would
 * hand a game a roster of absentees it then acts on: Imposter skips every speaker and jumps to
 * the vote, and "everyone connected has voted" closes after the first phone is back.
 */
export const RECONNECT_GRACE_MS = 20_000;
/**
 * The least time between two tries at a pack catalog that could not be read, so a database that
 * is down is not asked again by every phone that joins.
 */
export const CATALOG_RETRY_MS = 5_000;
/** Close code sent to kicked, idle, crowded-out and silent sockets. */
const KICK = 1000;

export const ANONYMOUS_CALLER: Caller = { kind: "anonymous" };
const HOST_CALLER: Caller = { kind: "host" };

const BAD_MESSAGE: ServerMessage = {
  t: "error",
  code: "bad-message",
  message: "Malformed message.",
};
const NO_ROOM: ServerMessage = {
  t: "error",
  code: "room-not-found",
  message: "This room is gone.",
};
const RATE_LIMITED: ServerMessage = {
  t: "error",
  code: "rate-limited",
  message: "Slow down a moment.",
};

/** One accepted socket. The Durable Object adapter wraps Cloudflare's WebSocket in this. */
export interface HubSocket {
  send(message: ServerMessage): void;
  close(code: number, reason: string): void;
  caller(): Caller;
  setCaller(caller: Caller): void;
  /** Epoch ms the socket was accepted. It outlives hibernation, as `caller` does. */
  openedAt(): number;
  /** Epoch ms its client last pinged or sent a frame, or else opened it. Outlives hibernation. */
  heardAt(): number;
  /** Notes a frame from its client. Pings need no note: the runtime times those itself. */
  heard(at: number): void;
  /** Whether `close` was called here. A client that never answers it can still send frames. */
  wasClosed(): boolean;
}

/** Every socket the adapter holds, including sockets restored after hibernation. */
export interface HubSockets {
  all(): HubSocket[];
  add(socket: HubSocket): void;
}

/** The room as saved, with the running game's awake count riding along in the same write. */
export interface SavedRoom extends RoomSnapshot {
  /** Missing before a room's first game, and in rooms saved before games were metered. */
  awake?: AwakeTally;
  /** Set while the pack catalog has never been read. Missing once it has, even if it was empty. */
  catalogUnread?: true;
}

/** The slice of Durable Object storage the hub uses. */
export interface HubStorage extends AlarmStorage {
  get(): Promise<SavedRoom | undefined>;
  put(snapshot: SavedRoom): Promise<void>;
  deleteAll(): Promise<void>;
  /** When a restored room stops waiting for phones; undefined when no wait is outstanding. */
  getGraceUntil(): Promise<number | undefined>;
  setGraceUntil(at: number | null): Promise<void>;
}

/** Where finished games are recorded. */
export interface StatsRecorder {
  record(stats: MatchStats): Promise<void>;
}

export interface HubOptions {
  games: AnyGame[];
  content: ContentSource;
  storage: HubStorage;
  sockets: HubSockets;
  stats: StatsRecorder;
  now: () => number;
  newToken: () => string;
  seed: () => number;
}

/** A freshly accepted socket and the 101 response that carries it back to the client. */
export interface OpenedSocket {
  response: Response;
  socket: HubSocket;
}

/** Room code from a WebSocket URL, normalized; null when the URL is unusable. */
export function roomCodeFromUrl(url: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  return roomCodeFromPath(pathname);
}

/** Room code form of a pathname: the last segment, when it looks like a code. */
export function roomCodeFromPath(pathname: string): string | null {
  const code = normalizeRoomCode(pathname.split("/").pop() ?? "");
  return ROOM_CODE_RE.test(code) ? code : null;
}

/**
 * All of the room logic, with sockets, storage, content, stats and the clock
 * injected: init, info, accept, message, close, alarm and effect handling.
 * The Durable Object adapter in room.ts only supplies Cloudflare bindings.
 */
export class RoomHub {
  private readonly options: HubOptions;
  private room: RoomCore | null;
  /**
   * False only for a room rebuilt from storage, until `resumeIfNeeded` has run. A restored
   * room may have been saved mid-start, with the content load that would have finished it
   * lost along with the instance that was running it.
   */
  private resumed: boolean;
  /**
   * One frame budget per seat, whatever number of sockets it speaks through, and one per socket
   * that has not joined yet. A seat keeps its budget when its sockets close, or a reconnect
   * would buy a new one. Hibernation forgets them all, by when any budget has long refilled.
   */
  private readonly budgets: Map<HubSocket | string, Budget>;
  /** Who reacted within the last cooldown. Never stored: see reaction-cooldown.ts. */
  private readonly reactionTimes: ReactionTimes;
  /**
   * When a restored room stops waiting for phones and reconciles seats against live sockets;
   * null for a room that was not restored, or once it has. It lives in storage too, because
   * a process can be gone again before the alarm rings (hibernation, another deploy), and a
   * wait that restarted with every process would be pushed back forever.
   */
  private reconcileAt: number | null;
  private readonly meter: AwakeMeter;
  private readonly alarmBooking: AlarmBooking;
  /** The room has no packs because reading them failed. Saved with it, to outlast an eviction. */
  private catalogUnread: boolean;
  /** When a retry last began. Not saved: a new process may try at once. */
  private catalogTriedAt: number | null;

  constructor(options: HubOptions, snapshot?: SavedRoom) {
    this.options = options;
    this.meter = new AwakeMeter(
      options.now,
      snapshot?.awake,
      !this.hasLiveSeat(),
    );
    this.room = snapshot
      ? restoreRoom(snapshot, options.games, options.newToken)
      : null;
    this.resumed = snapshot === undefined;
    this.budgets = new Map();
    this.reactionTimes = new Map();
    this.reconcileAt = null;
    this.alarmBooking = new AlarmBooking(options.storage);
    this.catalogUnread = snapshot?.catalogUnread === true;
    this.catalogTriedAt = null;
  }

  /** True when this room owns the code, so the adapter can 404 every other socket. */
  accepts(code: string): boolean {
    return this.room !== null && this.room.code === code;
  }

  /** Accepts a socket: anonymous until it says hello or joins. */
  accept(socket: HubSocket): void {
    this.options.sockets.add(socket);
    socket.setCaller(ANONYMOUS_CALLER);
    const open = this.openSockets();
    // Seats have a limit of their own that leaves space here, so what overflows never joined.
    const waiting = open.filter((other) => other !== socket && seatOf(other.caller()) === null);
    closeOldest(waiting, open.length - MAX_SOCKETS_PER_ROOM);
  }

  /** Answers the WebSocket upgrade for /ws/:code. */
  upgrade(url: string, open: () => OpenedSocket): Response {
    this.meter.countEvent();
    const code = roomCodeFromUrl(url);
    if (code === null || !this.accepts(code))
      return new Response("room not found", { status: 404 });
    const opened = open();
    this.accept(opened.socket);
    return opened.response;
  }

  /** Creates the room. Returns false when another active room already owns this code. */
  async init(
    code: string,
    hostToken: string,
    sharedScreen = true,
    contentLanguage: ContentLanguage = "en",
  ): Promise<boolean> {
    const now = this.options.now();
    if (this.room && !this.room.isIdleSince(now, IDLE_MS)) return false;

    const room = createRoom({
      code,
      hostToken,
      games: this.options.games,
      seed: this.options.seed(),
      now,
      newToken: this.options.newToken,
      sharedScreen,
      contentLanguage,
    });
    this.room = room;
    this.budgets.clear();
    // A brand-new room has no seats a crash could have stranded, so it needs no grace.
    this.resumed = true;
    this.reconcileAt = null;
    // A reused idle instance can still hold the wait an earlier room booked here. Left in
    // place, it would cut short the grace a future restore gives its phones.
    await this.options.storage.setGraceUntil(null);

    const packs = await this.loadPacks();
    this.catalogUnread = packs === null;
    this.catalogTriedAt = null;
    const result = room.setPackCatalog(packs ?? [], this.options.now());
    // The snapshot comes first: once it is saved this code holds a room, and only the wake
    // booked after it may fail without undoing the create. A new room is always saved, even when
    // an empty catalog "changed" nothing in it: storage has never heard of this room.
    await this.save(room);
    this.notify(result);
    await this.armFirstAlarm(code);
    await this.runEffects(result.effects);
    return true;
  }

  /** Room metadata for GET /api/rooms/:code. Null when the room was never initialized. */
  info(): RoomInfoResponse | null {
    this.meter.countEvent();
    const room = this.room;
    if (!room) return null;
    const view = room.hostView(this.options.now());
    const playerCount = view.players.length;
    return {
      code: view.code,
      exists: true,
      locked: view.locked,
      inGame: view.phase !== "lobby",
      playerCount,
      joinable: !view.locked && playerCount < MAX_PLAYERS,
    };
  }

  /**
   * Charges one frame to this socket's seat, or to the socket itself before it has joined.
   *
   * Frames are spent before anything else looks at them: a change costs a storage write and a
   * broadcast to the whole room, so an unthrottled sender multiplies its own rate by the size
   * of the party. The budget is generous next to real play — a Doodle Bluff pad sends one frame
   * per finished stroke — and stingy next to a script.
   */
  private affords(socket: HubSocket, now: number): boolean {
    const payer = seatOf(socket.caller()) ?? socket;
    const budget = this.budgets.get(payer) ?? newBudget(now);
    const result = spend(budget, now);
    this.budgets.set(payer, result.budget);
    if (result.warn) socket.send(RATE_LIMITED);
    return result.allowed;
  }

  /** Handles one raw socket frame. */
  message(socket: HubSocket, raw: string | ArrayBuffer): Promise<void> {
    return this.meter.during(() => this.handleFrame(socket, raw));
  }

  /** A socket closed or errored. */
  close(socket: HubSocket): Promise<void> {
    return this.meter.during(() => this.handleClose(socket));
  }

  /** Deadline tick: run the game clock, then delete an idle room. */
  alarm(): Promise<void> {
    return this.meter.during(() => this.handleAlarm());
  }

  // ---------- internals ----------

  /**
   * A reaction leaves before anything here can write: not only `apply`, but `resumeIfNeeded`
   * too, which stores a grace window and sets the alarm on the first wake after hibernation. A
   * reaction can be that wake, and the next real message or alarm still does the resuming.
   */
  private async handleFrame(
    socket: HubSocket,
    raw: string | ArrayBuffer,
  ): Promise<void> {
    if (socket.wasClosed()) return;
    socket.heard(this.options.now());
    const affordable = this.affords(socket, this.options.now());
    const parsed = affordable ? parseClientMessage(raw) : null;
    if (parsed?.t === "react") {
      this.relayReaction(socket.caller(), parsed.reaction);
      return;
    }
    await this.resumeIfNeeded();
    if (affordable) await this.command(socket, parsed);
  }

  /** Runs a parsed message through the room; null is a frame that did not parse. */
  private async command(
    socket: HubSocket,
    parsed: RoomCommand | null,
  ): Promise<void> {
    if (!parsed) {
      socket.send(BAD_MESSAGE);
      return;
    }
    const room = this.room;
    if (!room) {
      socket.send(NO_ROOM);
      return;
    }

    const result = room.handle(socket.caller(), parsed, this.options.now());
    // A welcome promotes the socket so its own view can be broadcast this round.
    for (const reply of result.reply) {
      if (reply.t === "welcome") this.seat(socket, callerForWelcome(reply));
    }
    await this.apply(result, socket);
    // Only after the answer, so a slow database never holds up a join.
    if (wantsPacks(parsed, result)) await this.retryCatalog(room);
  }

  /**
   * Reads the pack catalog again if it has never been read. Such a room has no packs, so it is
   * always in the lobby and holds no choice of packs to disturb. The first answer settles it:
   * a slower one arriving after that is dropped, since the VIP may have chosen by then.
   */
  private async retryCatalog(room: RoomCore): Promise<void> {
    const now = this.options.now();
    if (!this.catalogUnread || !this.mayRetryCatalog(now)) return;
    this.catalogTriedAt = now;
    const packs = await this.loadPacks();
    if (packs === null || !this.catalogUnread || this.room !== room) return;
    this.catalogUnread = false;
    // Always a change worth saving: an empty catalog that was read is not read again.
    const result = room.setPackCatalog(packs, this.options.now());
    await this.apply({ ...result, changed: true });
  }

  private mayRetryCatalog(now: number): boolean {
    return this.catalogTriedAt === null || now - this.catalogTriedAt >= CATALOG_RETRY_MS;
  }

  /** Gives a socket its seat, closing the seat's oldest sockets when it has too many. */
  private seat(socket: HubSocket, caller: Caller): void {
    socket.setCaller(caller);
    const others = this.otherSockets(caller, socket);
    closeOldest(others, others.length + 1 - MAX_SOCKETS_PER_SEAT);
  }

  /**
   * Passes a reaction on to the screens that draw the stage, and forgets it. No snapshot, no
   * storage, no alarm and no view broadcast: a dozen people tapping must cost the room nothing
   * but the frames themselves. One that comes too soon, or after the reveal has closed, is
   * dropped without a word, since a tap racing the end of a phase is nobody's mistake.
   */
  private relayReaction(caller: Caller, reaction: ReactionId): void {
    const room = this.room;
    if (!room || caller.kind !== "player") return;
    const { playerId } = caller;
    if (!room.canReact(playerId)) return;
    if (!takeReaction(this.reactionTimes, playerId, this.options.now())) return;
    for (const socket of this.openSockets()) {
      if (room.drawsStage(socket.caller())) socket.send({ t: "reaction", playerId, reaction });
    }
  }

  private async handleClose(socket: HubSocket): Promise<void> {
    await this.resumeIfNeeded();
    // Only a socket that never joined has a budget of its own, and it can never spend again.
    this.budgets.delete(socket);
    const room = this.room;
    if (!room) return;
    const caller = socket.caller();
    if (caller.kind === "anonymous") return;
    if (this.otherSockets(caller, socket).length > 0) return;

    await this.apply(leave(room, caller, this.options.now()));
  }

  private async handleAlarm(): Promise<void> {
    this.alarmBooking.rang();
    await this.resumeIfNeeded();
    const room = this.room;
    if (!room) return;
    const now = this.options.now();
    const reconciled = await this.reconcileWhenDue(room, now);
    // Before the tick: a phase that starts now should already know who is not there.
    const dropped = this.dropSilent(room, now);
    await this.apply(mergeResults([reconciled, dropped, room.tick(now)]));
    if (!room.isIdleSince(now, IDLE_MS)) return;

    this.room = null;
    for (const socket of this.openSockets()) socket.close(KICK, "idle");
    // deleteAll() leaves a booked alarm in place, so a swept room clears it separately.
    await this.alarmBooking.cancel();
    await this.options.storage.deleteAll();
  }

  /**
   * Picks up a start that a restart interrupted, or leaves a game that a deploy removed, on
   * whatever wakes this instance first.
   * The flag flips before the await so two concurrent entry points cannot both re-issue
   * the load, and a room that was not starting simply produces nothing to apply.
   */
  private async resumeIfNeeded(): Promise<void> {
    if (this.resumed) return;
    this.resumed = true;
    const room = this.room;
    if (!room) return;
    const now = this.options.now();
    await this.beginGrace(now);
    await this.armAlarm();
    await this.savePartialCount(room);
    const result = room.resumeStart(now);
    if (!result.changed && result.effects.length === 0) return;
    // Only a start that goes on was interrupted. Any other result leaves the room in the lobby,
    // where the next game's count begins whole.
    if (result.effects.some((effect) => effect.type === "load-content")) {
      this.meter.startInterrupted();
    }
    await this.apply(result);
  }

  /**
   * Phones that come back to a restarted room may change nothing in it, so no snapshot would
   * be written, and after its next sleep the room would take the broken count for a whole one.
   * One write per restart settles it. The count is only a stat, so a failure stops here.
   */
  private async savePartialCount(room: RoomCore): Promise<void> {
    if (!this.meter.newlyPartial) return;
    try {
      await this.save(room);
    } catch (error) {
      console.error("failed to mark the awake count as partial", error);
    }
  }

  /**
   * Picks up the wait an earlier process began, or begins one: every wake might follow a crash.
   * The caller books its alarm either way: the wake may be an event that never reaches `apply`,
   * and an earlier process may have died between storing the wait and booking it.
   */
  private async beginGrace(now: number): Promise<void> {
    const stored = await this.options.storage.getGraceUntil();
    if (stored !== undefined) {
      this.reconcileAt = stored;
      return;
    }
    this.reconcileAt = now + RECONNECT_GRACE_MS;
    await this.options.storage.setGraceUntil(this.reconcileAt);
  }

  /** Reconciles once the grace is over; an empty result before that. */
  private async reconcileWhenDue(room: RoomCore, now: number): Promise<HandleResult> {
    if (this.reconcileAt === null || now < this.reconcileAt) {
      return mergeResults([]);
    }
    this.reconcileAt = null;
    await this.options.storage.setGraceUntil(null);
    return this.reconcileConnections(room, now);
  }

  /**
   * The snapshot remembers who was connected, but a crash or deploy kills every socket
   * without a close event reaching the new instance, so a seat can be saved as connected
   * with nothing behind it. That seat would hold the VIP crown, stall the game's
   * connected-player checks and keep the room from ever going idle. What survived
   * hibernation is exactly what `sockets.all()` holds, so the sockets decide.
   */
  private reconcileConnections(room: RoomCore, now: number): HandleResult {
    const live = this.liveCallers();
    const results = room
      .playerIds()
      .map((id) => room.setConnected(id, live.players.has(id), now));
    results.push(room.setHostConnected(live.host, now));
    return mergeResults(results);
  }

  /**
   * Counts seats that have gone silent as gone, during a game that has someone left to wait for
   * them. The TV holds nobody up, but the phones should know when it is not there. Their sockets
   * are closed, so a client that is still alive hears of it and comes back like any other.
   */
  private dropSilent(room: RoomCore, now: number): HandleResult {
    const heard = this.heardSeats();
    if (!someoneWaits(this.heardPlaying(room, heard), now)) return mergeResults([]);
    const gone = this.openSockets().filter((socket) => {
      const at = heard.get(seatOf(socket.caller()));
      return at !== undefined && isSilent(at, now);
    });
    for (const socket of gone) socket.close(KICK, SILENT);
    return mergeResults(gone.map((socket) => leave(room, socket.caller(), now)));
  }

  /** When each seat with an open socket was last heard, through whichever of them is newest. */
  private heardSeats(): Map<string | null, number> {
    const heard = new Map<string | null, number>();
    for (const socket of this.openSockets()) {
      const seat = seatOf(socket.caller());
      if (seat !== null) heard.set(seat, Math.max(heard.get(seat) ?? 0, socket.heardAt()));
    }
    return heard;
  }

  /** The same for the players in the running game alone; empty when there is none. */
  private heardPlaying(room: RoomCore, heard = this.heardSeats()): number[] {
    return room
      .playingIds()
      .map((id) => heard.get(playerSeat(id)))
      .filter((at) => at !== undefined);
  }

  /**
   * Every socket still in use. The runtime goes on listing one this room closed until its client
   * answers, which a dead or hostile client never does.
   */
  private openSockets(): HubSocket[] {
    return this.options.sockets.all().filter((socket) => !socket.wasClosed());
  }

  private hasLiveSeat(): boolean {
    const live = this.liveCallers();
    return live.host || live.players.size > 0;
  }

  private liveCallers(): LiveCallers {
    const players = new Set<string>();
    let host = false;
    for (const socket of this.openSockets()) {
      const caller = socket.caller();
      if (caller.kind === "host") host = true;
      if (caller.kind === "player") players.add(caller.playerId);
    }
    return { players, host };
  }

  /** The pack catalog, or null when it could not be read. */
  private async loadPacks(): Promise<PackMeta[] | null> {
    try {
      return await this.options.content.listPacks();
    } catch (error) {
      // The room opens without packs, and asks again: see retryCatalog.
      console.error("failed to load the pack catalog", error);
      return null;
    }
  }

  private otherSockets(caller: Caller, exclude: HubSocket): HubSocket[] {
    const seat = seatOf(caller);
    return this.openSockets().filter(
      (socket) => socket !== exclude && seatOf(socket.caller()) === seat,
    );
  }

  /**
   * Persist when the room changed, reply to the caller, then either rebroadcast
   * every socket's view (a real change) or send just the caller's own view when
   * a no-op reply carries a welcome (a reconnect promoting the socket). Then re-arm
   * the alarm and run effects.
   *
   * The alarm is armed before the effects run, not after: "load-content" is an await on
   * the outside world, and a start whose snapshot is already saved as "starting" must have
   * a wake-up booked before that await, or an instance that dies inside it leaves a room
   * no alarm will ever visit.
   */
  private async apply(result: HandleResult, socket?: HubSocket): Promise<void> {
    if (!this.room) return;
    await this.store(result);
    if (socket) for (const reply of result.reply) socket.send(reply);
    this.notify(result, socket);
    await this.armAlarm();
    await this.runEffects(result.effects);
  }

  /** Broadcasts on a real change; otherwise sends only a welcomed caller its own view. */
  private notify(result: HandleResult, socket?: HubSocket): void {
    const now = this.options.now();
    if (result.changed) {
      this.broadcast(now);
      return;
    }
    if (socket && hasWelcome(result.reply)) this.sendView(socket, now);
  }

  private broadcast(now: number): void {
    const room = this.room;
    if (!room) return;
    // A second tab or TV sees what the first does, so each seat's view is built once.
    const views = new Map<string | null, RoomView | null>();
    for (const socket of this.openSockets()) {
      const caller = socket.caller();
      const seat = seatOf(caller);
      const view = views.has(seat) ? views.get(seat) : viewFor(room, caller, now);
      views.set(seat, view ?? null);
      if (view) socket.send({ t: "state", view });
    }
  }

  /** Sends one socket its own current view, when its caller still belongs to the room. */
  private sendView(socket: HubSocket, now: number): void {
    const view = this.room && viewFor(this.room, socket.caller(), now);
    if (view) socket.send({ t: "state", view });
  }

  /** Effects run in order: a disconnect must not race the game start it belongs to. */
  private runEffects(effects: RoomEffect[]): Promise<void> {
    return effects.reduce(async (previous, effect) => {
      await previous;
      await this.runEffect(effect);
    }, Promise.resolve());
  }

  private async runEffect(effect: RoomEffect): Promise<void> {
    try {
      await this.applyEffect(effect);
    } catch (error) {
      if (effect.type === "load-content" && this.room) {
        console.error("load-content failed, aborting the start", error);
        await this.apply(this.room.abortStart(this.options.now(), effect.startId));
        return;
      }
      console.error(`room effect ${effect.type} failed`, error);
    }
  }

  private async applyEffect(effect: RoomEffect): Promise<void> {
    switch (effect.type) {
      case "load-content": {
        const room = this.room;
        if (!room) return;
        this.meter.begin();
        const content = await this.options.content.loadContent(
          effect.kind,
          effect.packIds,
        );
        await this.apply(
          room.beginGame(content, this.options.now(), effect.startId),
        );
        return;
      }
      case "disconnect-player": {
        this.disconnectPlayer(effect.playerId);
        return;
      }
      case "notify-error": {
        this.sendToPlayers(effect.playerIds, {
          t: "error",
          code: effect.code,
          message: effect.message,
        });
        return;
      }
      case "game-finished": {
        await this.options.stats.record({
          gameId: effect.gameId,
          playerCount: effect.playerCount,
          durationMs: effect.durationMs,
          completed: effect.completed,
          finishedAt: this.options.now(),
          ...this.meter.finish(),
        });
        return;
      }
    }
  }

  /** Sends one message to every socket of the named players; a player with none is skipped. */
  private sendToPlayers(playerIds: string[], message: ServerMessage): void {
    const wanted = new Set(playerIds);
    for (const socket of this.openSockets()) {
      const caller = socket.caller();
      if (caller.kind !== "player" || !wanted.has(caller.playerId)) continue;
      socket.send(message);
    }
  }

  private disconnectPlayer(playerId: string): void {
    this.budgets.delete(playerSeat(playerId));
    for (const socket of this.openSockets()) {
      const caller = socket.caller();
      if (caller.kind !== "player" || caller.playerId !== playerId) continue;
      socket.send({ t: "kicked" });
      socket.close(KICK, "kicked");
    }
  }

  /** Saves the room when the change touched it: the snapshot is what a restart reads back. */
  private async store(result: HandleResult): Promise<void> {
    const room = this.room;
    if (room && result.changed) await this.save(room);
  }

  private save(room: RoomCore): Promise<void> {
    return this.options.storage.put({
      ...room.snapshot(),
      awake: this.meter.saved(),
      ...(this.catalogUnread && { catalogUnread: true }),
    });
  }

  /**
   * Books a new room's first wake. The snapshot is already saved, so the code holds a room
   * even when the alarm cannot be booked: a throw here must not read as "no room" and send
   * the router looking for another code, which would leave two rooms under one day's count.
   * Every later wake arms the alarm again.
   */
  private async armFirstAlarm(code: string): Promise<void> {
    try {
      await this.armAlarm();
    } catch (error) {
      console.error("failed to arm the new room's first alarm", code, error);
    }
  }

  private async armAlarm(): Promise<void> {
    const room = this.room;
    if (!room) return;
    const now = this.options.now();
    await this.alarmBooking.book(this.nextWake(room, now), now);
  }

  /**
   * The next thing the room has to do unprompted: a deadline, the end of a restart's wait, the
   * idle sweep of an empty room, or a look for silent phones. With none of those it still wakes
   * within two hours, to look again. An idle time already past belongs to a room that cannot be
   * swept yet, such as one in the middle of a game; waking for that would ring in a loop.
   */
  private nextWake(room: RoomCore, now: number): Wake {
    const idleAt = room.idleAt(IDLE_MS);
    const known = [
      room.nextDeadline(),
      this.reconcileAt,
      idleAt !== null && idleAt > now ? idleAt : null,
    ].filter((at) => at !== null);
    const latest = now + IDLE_MS;
    const next = Math.min(latest, ...known);
    // Every ring looks for silent phones, so a look of its own is only worth a wake when nothing
    // rings soon after: a drop cannot end a phase sooner than its grace. Pings keep putting it
    // off, and an alarm that rings before it does no harm, so that is not worth a write.
    const check = nextCheck(this.heardPlaying(room), now);
    if (check !== null && check + LEFT_PLAYER_GRACE_MS < next) return { at: check, orEarlier: true };
    return { at: next, orEarlier: next === latest };
  }
}

/** Who still has a socket open. */
interface LiveCallers {
  players: Set<string>;
  host: boolean;
}

/** One result standing for several, so a batch of changes persists and broadcasts once. */
function mergeResults(results: HandleResult[]): HandleResult {
  return {
    reply: results.flatMap((r) => r.reply),
    effects: results.flatMap((r) => r.effects),
    changed: results.some((r) => r.changed),
  };
}

function hasWelcome(reply: ServerMessage[]): boolean {
  return reply.some((message) => message.t === "welcome");
}

/** Someone took their seat, or the VIP picked a game: a good moment to have packs to show. */
function wantsPacks(message: RoomCommand, result: HandleResult): boolean {
  if (message.t === "pick-game") return result.reply.length === 0;
  return hasWelcome(result.reply);
}

function callerForWelcome(
  reply: Extract<ServerMessage, { t: "welcome" }>,
): Caller {
  return reply.role === "host"
    ? HOST_CALLER
    : { kind: "player", playerId: reply.playerId };
}

const HOST_SEAT = "host";

function playerSeat(playerId: string): string {
  return `player:${playerId}`;
}

/** Names the seat a caller speaks for, the same for all its sockets; null before it has one. */
function seatOf(caller: Caller): string | null {
  if (caller.kind === "player") return playerSeat(caller.playerId);
  return caller.kind === "host" ? HOST_SEAT : null;
}

/** Marks the seat a caller speaks for as gone. */
function leave(room: RoomCore, caller: Caller, now: number): HandleResult {
  if (caller.kind === "player") return room.setConnected(caller.playerId, false, now);
  return caller.kind === "host" ? room.setHostConnected(false, now) : mergeResults([]);
}

/** What this caller sees now, or null when they have no seat in the room. */
function viewFor(room: RoomCore, caller: Caller, now: number): RoomView | null {
  if (caller.kind === "host") return room.hostView(now);
  if (caller.kind !== "player" || !room.playerIds().includes(caller.playerId)) return null;
  return room.playerView(caller.playerId, now);
}

/** Closes the `count` sockets that have been open the longest; none when `count` is not positive. */
function closeOldest(sockets: HubSocket[], count: number): void {
  if (count <= 0 || sockets.length === 0) return;
  const oldest = sockets.reduce((a, b) => (b.openedAt() < a.openedAt() ? b : a));
  oldest.close(KICK, CROWDED);
  closeOldest(sockets.filter((socket) => socket !== oldest), count - 1);
}
