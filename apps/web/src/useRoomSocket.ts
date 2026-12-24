// WebSocket room connection: hello/join, reconnect backoff, ping, latest view.
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { ERROR_CODES, PING_EVERY_MS, REACTIONS } from "@opg/protocol";
import type {
  ClientMessage,
  ErrorCode,
  PlayerId,
  ReactionId,
  RoomView,
  ServerMessage,
} from "@opg/protocol";
import { clockOffsetFrom, createServerClock, nextClockSamples } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { ApiError, getRoomInfo } from "./api";
import { useLiveReactions } from "./useLiveReactions";
import type { LiveReaction } from "./useLiveReactions";

export type RoomSocketStatus =
  | "connecting"
  | "open"
  | "reconnecting"
  | "closed";

export interface RoomSocketError {
  code: ErrorCode;
  message: string;
}

export interface UseRoomSocketOptions {
  code: string;
  role: "host" | "player";
  /** Required for the host role. */
  hostToken?: string | null;
  /** Display name for the first player join. */
  name?: string | null;
  enabled?: boolean;
}

export interface RoomSocket {
  status: RoomSocketStatus;
  view: RoomView | null;
  lastError: RoomSocketError | null;
  kicked: boolean;
  /** The room no longer exists, so the socket has stopped trying to reach it. */
  gone: boolean;
  playerId: PlayerId | null;
  /** Server-corrected clock; its offset is sampled as each state frame arrives. */
  clock: ServerClock;
  /** Reactions on the stage right now. Always empty on a phone in a shared-screen room. */
  reactions: readonly LiveReaction[];
  send: (message: ClientMessage) => void;
  join: (name: string) => void;
  clearError: () => void;
}

const BACKOFF_START_MS = 500;
const BACKOFF_MAX_MS = 5_000;
/**
 * How long a tap made while the socket was down is still worth delivering. A party game moves
 * on: a vote replayed into the round after next is worse than one quietly dropped, and the
 * reconnect backoff caps at 5s, so anything older than this was lost to a real outage rather
 * than to the blip a backgrounded tab causes.
 */
const PENDING_TTL_MS = 10_000;
/**
 * Failed connects in a row before asking the API whether the room still exists. A socket to
 * a deleted room fails its upgrade with a 404 the browser hides behind a bare close, so
 * without this check a tab left open on a finished room retried every 5s, forever.
 */
const PROBE_AFTER_FAILURES = 3;
/** Close reason the Worker sends when it deletes an idle room. */
const IDLE_CLOSE_REASON = "idle";
/**
 * Close reason the Worker sends when this seat, or this room, has too many sockets and the oldest
 * makes way. Coming straight back would push out the next one, so a crowd of open tabs would
 * take turns twice a second; at the slowest retry they stay well inside the join limit.
 */
const CROWDED_CLOSE_REASON = "crowded";
const ROOM_GONE: RoomSocketError = {
  code: "room-not-found",
  message: "This room is gone.",
};

/**
 * The error codes an error frame may carry, taken straight from the protocol rather than
 * re-listed here. A copy that drifts fails silently and badly: an unknown code makes the whole
 * frame fail to parse, so the phone shows nothing at all — not even the server's English prose.
 * `no-language-packs` went its entire life like that, with translated copy already written for
 * it, because the old list was only checked as a subset. There is now one list, in @opg/protocol.
 */

const serverMessageSchema = z.union([
  z.object({ t: z.literal("welcome"), role: z.literal("host") }),
  z.object({
    t: z.literal("welcome"),
    role: z.literal("player"),
    playerId: z.string(),
    token: z.string(),
  }),
  // The view shape is produced by our own Worker; only the envelope is validated here.
  // SAFETY: state frames come from trusted server code, so the view payload needs no runtime decode.
  z.object({
    t: z.literal("state"),
    view: z.custom<RoomView>((value) => value !== null),
  }),
  z.object({
    t: z.literal("error"),
    code: z.enum(ERROR_CODES),
    message: z.string(),
  }),
  z.object({
    t: z.literal("reaction"),
    playerId: z.string(),
    reaction: z.enum(REACTIONS),
  }),
  z.object({ t: z.literal("kicked") }),
]);

/** Decodes one WebSocket frame; returns null when it is not a known server message. */
function parseServerMessage(raw: ClientFrame): ServerMessage | null {
  const text = z.string().safeParse(raw);
  if (!text.success) return null;
  let json: unknown;
  try {
    json = JSON.parse(text.data);
  } catch {
    return null;
  }
  const parsed = serverMessageSchema.safeParse(json);
  if (!parsed.success) return null;
  return parsed.data;
}

function playerTokenKey(code: string): string {
  return `opg:player:${code}`;
}

function readPlayerToken(code: string): string | null {
  try {
    return localStorage.getItem(playerTokenKey(code));
  } catch {
    return null;
  }
}

function writePlayerToken(code: string, token: string): void {
  try {
    localStorage.setItem(playerTokenKey(code), token);
  } catch {
    /* storage unavailable; session still works until reload */
  }
}

/** Raw frame as delivered by the browser socket: text, or binary we ignore. */
type ClientFrame = string | ArrayBuffer;

export interface ConnectionEvents {
  onStatus: (status: RoomSocketStatus) => void;
  onView: (view: RoomView) => void;
  onError: (error: RoomSocketError | null) => void;
  onKicked: () => void;
  onGone: () => void;
  onPlayer: (playerId: PlayerId) => void;
  onReaction: (playerId: PlayerId, reaction: ReactionId) => void;
}

/** Resolves false only when the server says the room does not exist. */
export type RoomExists = (code: string) => Promise<boolean>;

/** Asks GET /api/rooms/:code. Anything but a clear "not found" counts as the room existing. */
export async function roomExistsOnServer(code: string): Promise<boolean> {
  try {
    await getRoomInfo(code);
    return true;
  } catch (error) {
    return !(error instanceof ApiError && error.code === "not-found");
  }
}

/** A message the socket could not carry, held until the next socket opens or it goes stale. */
interface PendingMessage {
  data: string;
  expiresAt: number;
}

interface ConnectionState {
  code: string;
  role: "host" | "player";
  hostToken: string | null;
  name: string | null;
  token: string | null;
  events: ConnectionEvents;
  ws: WebSocket | null;
  detach: (() => void) | null;
  reconnectTimer: number | null;
  pingTimer: number | null;
  backoff: number;
  /** Sockets in a row that closed without ever opening. */
  failedOpens: number;
  socketOpened: boolean;
  roomExists: RoomExists;
  stopped: boolean;
  kicked: boolean;
  /** One slot per kind of tap, keyed by `pendingKey`. Bounded by the kinds that exist. */
  pending: Map<string, PendingMessage>;
}

export interface RoomConnection {
  send: (message: ClientMessage) => void;
  join: (name: string) => void;
  stop: () => void;
}

function clearTimers(state: ConnectionState): void {
  if (state.reconnectTimer !== null) window.clearTimeout(state.reconnectTimer);
  if (state.pingTimer !== null) window.clearInterval(state.pingTimer);
  state.reconnectTimer = null;
  state.pingTimer = null;
}

/** Writes to the socket when it is open. False means the frame did not go out. */
function sendRaw(state: ConnectionState, data: string): boolean {
  const ws = state.ws;
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(data);
  return true;
}

/** The discriminant every game's action carries; see each game's `actionSchema`. */
const actionKindSchema = z.object({ type: z.string() });

/**
 * What a buffered tap supersedes. One slot per kind, so a player who changes their pick three
 * times during a blip lands one pick rather than a replayed backlog of three. Game actions key
 * on their own discriminant, so a lie and the vote that follows it do not overwrite each other.
 */
function pendingKey(message: ClientMessage): string {
  if (message.t !== "game-action") return message.t;
  const kind = actionKindSchema.safeParse(message.action);
  return kind.success ? `game-action:${kind.data.type}` : "game-action";
}

/**
 * Holds a tap the closed socket could not carry. Dropping it is what a player feels as a tap
 * that did nothing: no error, no retry, just a vote that never counted. The reconnect overlay
 * promises the taps are safe, and this is what makes that true.
 */
function bufferMessage(
  state: ConnectionState,
  message: ClientMessage,
  data: string,
): void {
  state.pending.set(pendingKey(message), {
    data,
    expiresAt: Date.now() + PENDING_TTL_MS,
  });
}

/** Sends what the gap held back, oldest first, minus anything the round has outlived. */
function flushPending(state: ConnectionState): void {
  const held = [...state.pending.values()];
  state.pending.clear();
  const now = Date.now();
  for (const item of held) {
    if (item.expiresAt > now) sendRaw(state, item.data);
  }
}

function sendMessage(state: ConnectionState, message: ClientMessage): void {
  const data = JSON.stringify(message);
  if (sendRaw(state, data)) return;
  // A laugh that lands seconds late is about something else by then, so it is not kept.
  if (message.t === "react") return;
  bufferMessage(state, message, data);
}

function handleOpen(state: ConnectionState): void {
  state.backoff = BACKOFF_START_MS;
  state.failedOpens = 0;
  state.socketOpened = true;
  state.events.onStatus("open");
  state.events.onError(null);
  if (state.role === "host") {
    if (state.hostToken)
      sendMessage(state, { t: "host-hello", hostToken: state.hostToken });
  } else if (state.token) {
    sendMessage(state, {
      t: "join",
      name: state.name ?? "",
      token: state.token,
    });
  } else if (state.name) {
    sendMessage(state, { t: "join", name: state.name });
  }
  // After the hello, so the room knows who is speaking before the held taps arrive.
  flushPending(state);
  state.pingTimer = window.setInterval(() => sendRaw(state, "ping"), PING_EVERY_MS);
}

function handleError(state: ConnectionState, error: RoomSocketError): void {
  // The server only says this on an open socket once the room has been deleted under it.
  if (error.code === "room-not-found") roomGone(state);
  else state.events.onError(error);
}

function handleWelcome(state: ConnectionState, welcome: Extract<ServerMessage, { t: "welcome" }>): void {
  state.events.onError(null);
  if (welcome.role !== "player") return;
  state.token = welcome.token;
  writePlayerToken(state.code, welcome.token);
  state.events.onPlayer(welcome.playerId);
}

function handleMessage(state: ConnectionState, raw: ClientFrame): void {
  const message = parseServerMessage(raw);
  if (!message) return;
  switch (message.t) {
    case "welcome":
      handleWelcome(state, message);
      break;
    case "state":
      state.events.onView(message.view);
      break;
    case "error":
      handleError(state, { code: message.code, message: message.message });
      break;
    case "reaction":
      state.events.onReaction(message.playerId, message.reaction);
      break;
    case "kicked":
      state.kicked = true;
      state.stopped = true;
      state.events.onKicked();
      state.events.onStatus("closed");
      clearTimers(state);
      state.ws?.close();
      break;
  }
}

/** Stops for good: the room is deleted, so no reconnect can ever succeed. */
function roomGone(state: ConnectionState): void {
  stopConnection(state);
  state.events.onError(ROOM_GONE);
  state.events.onGone();
  state.events.onStatus("closed");
}

/** Counts a socket that closed before it opened, which is what a 404 upgrade looks like. */
function countFailedOpen(state: ConnectionState): void {
  if (!state.socketOpened) state.failedOpens += 1;
  state.socketOpened = false;
}

async function checkRoomStillExists(state: ConnectionState): Promise<void> {
  const exists = await state.roomExists(state.code);
  if (!exists && !state.stopped) roomGone(state);
}

function scheduleReconnect(state: ConnectionState): void {
  state.events.onStatus("reconnecting");
  const delay = state.backoff;
  state.backoff = Math.min(delay * 2, BACKOFF_MAX_MS);
  state.reconnectTimer = window.setTimeout(() => openSocket(state), delay);
}

function handleClose(state: ConnectionState, reason: string): void {
  if (state.pingTimer !== null) window.clearInterval(state.pingTimer);
  state.pingTimer = null;
  if (state.stopped || state.kicked) {
    state.events.onStatus("closed");
    return;
  }
  if (reason === IDLE_CLOSE_REASON) {
    roomGone(state);
    return;
  }
  countFailedOpen(state);
  if (reason === CROWDED_CLOSE_REASON) state.backoff = BACKOFF_MAX_MS;
  // The retry stays booked while the check runs; a "gone" answer cancels it.
  scheduleReconnect(state);
  if (state.failedOpens >= PROBE_AFTER_FAILURES) void checkRoomStillExists(state);
}

function ignoreSocketError(): void {
  /* onclose handles reconnect */
}

function noCleanup(): void {
  /* nothing to tear down when the socket is disabled */
}

function openSocket(state: ConnectionState): void {
  if (state.stopped) return;
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(
    `${scheme}://${window.location.host}/ws/${state.code}`,
  );
  state.ws = ws;
  const onOpen = () => handleOpen(state);
  const onMessage = (event: MessageEvent) => handleMessage(state, event.data);
  const onClose = (event: CloseEvent) => handleClose(state, event.reason);
  ws.addEventListener("open", onOpen);
  ws.addEventListener("message", onMessage);
  ws.addEventListener("close", onClose);
  ws.addEventListener("error", ignoreSocketError);
  state.detach = () => {
    ws.removeEventListener("open", onOpen);
    ws.removeEventListener("message", onMessage);
    ws.removeEventListener("close", onClose);
    ws.removeEventListener("error", ignoreSocketError);
  };
}

function stopConnection(state: ConnectionState): void {
  state.stopped = true;
  state.pending.clear();
  clearTimers(state);
  if (state.detach) {
    state.detach();
    state.detach = null;
  }
  const ws = state.ws;
  state.ws = null;
  if (ws) ws.close();
}

/**
 * Pings as soon as the page is looked at again. A locked phone's timers can stop with it, so the
 * next ping might be 25 seconds away, during which the room may take the player for gone. If the
 * room already has, this is also what tells the phone that its old socket is dead.
 */
function pingWhenSeen(state: ConnectionState): () => void {
  const onChange = () => {
    if (document.visibilityState === "visible") sendRaw(state, "ping");
  };
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** Opens a room socket and keeps it alive. Exported for direct tests of the transport. */
export function connectRoom(params: {
  code: string;
  role: "host" | "player";
  hostToken: string | null;
  name: string | null;
  events: ConnectionEvents;
  roomExists?: RoomExists;
}): RoomConnection {
  const state: ConnectionState = {
    code: params.code,
    role: params.role,
    hostToken: params.hostToken,
    name: params.name,
    token: readPlayerToken(params.code),
    events: params.events,
    ws: null,
    detach: null,
    reconnectTimer: null,
    pingTimer: null,
    backoff: BACKOFF_START_MS,
    failedOpens: 0,
    socketOpened: false,
    roomExists: params.roomExists ?? roomExistsOnServer,
    stopped: false,
    kicked: false,
    pending: new Map(),
  };
  openSocket(state);
  const stopWatching = pingWhenSeen(state);
  return {
    send: (message) => sendMessage(state, message),
    join: (name) => {
      // The name is what the next socket joins with (see handleOpen), so a join that lands in
      // a gap needs no buffer of its own — buffering it would join twice on the way back.
      state.name = name;
      const token = state.token;
      sendRaw(
        state,
        JSON.stringify(token ? { t: "join", name, token } : { t: "join", name }),
      );
    },
    stop: () => {
      stopWatching();
      stopConnection(state);
    },
  };
}

/**
 * Collects clock samples outside of React state and exposes a clock over the running estimate.
 * Each new socket starts a fresh estimate (a phone waking from sleep may have resynced its clock),
 * but the old estimate keeps serving until the new socket's first sample lands.
 */
function createClockSampler() {
  let samples: number[] = [];
  let restarting = false;
  return {
    push: (sample: number) => {
      samples = restarting ? [sample] : nextClockSamples(samples, sample);
      restarting = false;
    },
    restart: () => {
      restarting = true;
    },
    clock: createServerClock(() => clockOffsetFrom(samples)),
  };
}

export function useRoomSocket({
  code,
  role,
  hostToken,
  name,
  enabled = true,
}: UseRoomSocketOptions): RoomSocket {
  const [status, setStatus] = useState<RoomSocketStatus>(
    enabled ? "connecting" : "closed",
  );
  const [view, setView] = useState<RoomView | null>(null);
  const [lastError, setLastError] = useState<RoomSocketError | null>(null);
  const [kicked, setKicked] = useState(false);
  const [gone, setGone] = useState(false);
  const [playerId, setPlayerId] = useState<PlayerId | null>(null);
  const connectionRef = useRef<RoomConnection | null>(null);
  const [sampler] = useState(createClockSampler);
  const clock = sampler.clock;
  const { reactions, add: addReaction } = useLiveReactions();

  const clearError = useCallback(() => setLastError(null), []);
  const send = useCallback((message: ClientMessage) => {
    connectionRef.current?.send(message);
  }, []);
  const join = useCallback((joinName: string) => {
    connectionRef.current?.join(joinName);
  }, []);

  useEffect(() => {
    if (!enabled || !code) return noCleanup;
    const connection = connectRoom({
      code,
      role,
      hostToken: hostToken ?? null,
      name: name ?? null,
      events: {
        onStatus: (next) => {
          if (next === "open") sampler.restart();
          setStatus(next);
        },
        onView: (nextView) => {
          sampler.push(nextView.serverNow - Date.now());
          setView(nextView);
        },
        onError: setLastError,
        onKicked: () => setKicked(true),
        onGone: () => setGone(true),
        onPlayer: setPlayerId,
        onReaction: addReaction,
      },
    });
    connectionRef.current = connection;
    return () => {
      connectionRef.current = null;
      connection.stop();
    };
  }, [code, role, hostToken, name, enabled, sampler, addReaction]);

  return {
    status: enabled ? status : "closed",
    view,
    lastError,
    kicked,
    gone,
    playerId,
    clock,
    reactions,
    send,
    join,
    clearError,
  };
}
