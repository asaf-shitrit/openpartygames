import { z } from "zod";

// Wire protocol shared by the Worker, the Room Durable Object, the host screen and phones.
// Everything here is JSON-serializable. Game-specific view shapes live in each game package.

export type PlayerId = string;

export const AVATARS = [
  "blob",
  "toast",
  "drop",
  "cloud",
  "star",
  "cat",
  "ghost",
  "bean",
  "robot",
  "mushroom",
  "egg",
  "sun",
] as const;
export type AvatarId = (typeof AVATARS)[number];

export type Rating = "family" | "teen" | "adult";
export const RATINGS: readonly Rating[] = ["family", "teen", "adult"];

/**
 * A room's content language: which packs it can draw from. Distinct from a player's own
 * UI language (`@opg/i18n`'s `Locale`) — the secret word is shared state, so it is a
 * property of the room, not of a player.
 */
export type ContentLanguage = "en" | "he";
export const CONTENT_LANGUAGES: readonly ContentLanguage[] = ["en", "he"];

/** How many rounds a game plays: its normal count, or about half of it. */
export const GAME_LENGTHS = ["standard", "quick"] as const;
export type GameLength = (typeof GAME_LENGTHS)[number];

/** How long players get to write, draw, describe, guess and vote. */
export const GAME_PACES = ["normal", "relaxed"] as const;
export type GamePace = (typeof GAME_PACES)[number];

/** The house rules the VIP picks in the lobby. They belong to the room and outlast each game. */
export interface RoomOptions {
  length: GameLength;
  pace: GamePace;
}

/** What a room plays by until its VIP says otherwise, and what one saved before options had. */
export const DEFAULT_ROOM_OPTIONS: Readonly<RoomOptions> = { length: "standard", pace: "normal" };

/**
 * The four things a phone can throw at the shared stage during a reveal. Ephemeral: a reaction
 * is relayed to the screens that draw a stage and forgotten. It is not room state, so it is in
 * no view and no snapshot.
 */
export const REACTIONS = ["haha", "whoa", "clap", "sus"] as const;
export type ReactionId = (typeof REACTIONS)[number];

/** One reaction per player in this long. The server enforces it; the phone's buttons mirror it. */
export const REACTION_COOLDOWN_MS = 1500;

/**
 * How often an open client sends the text frame "ping". The runtime answers it without waking the
 * room, and the room takes a client that has stopped for a lost one (`silence.ts` in the Worker),
 * so pinging less often than this gets healthy players dropped.
 */
export const PING_EVERY_MS = 25_000;

// Consonants only (no vowels, no Y) so codes can't spell words.
export const ROOM_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_RE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const NAME_MAX_LENGTH = 12;

export function normalizeRoomCode(input: string): string {
  return input.trim().toUpperCase();
}

// ---------- Views (server -> client, recomputed and sent in full after every change) ----------

export type RoomPhase = "lobby" | "starting" | "in-game";

/**
 * Which lobby screen the TV shows:
 * - "join": room code, QR and players (default)
 * - "pick": the VIP has touched the game or pack picker since the lobby opened
 * - "results": a game just finished; stays until the VIP picks, toggles a pack or starts
 */
export type LobbyScreen = "join" | "pick" | "results";

export interface PlayerSummary {
  id: PlayerId;
  name: string;
  avatar: AvatarId | null;
  connected: boolean;
  isVip: boolean;
  crowns: number;
  /** Joined while a game was running; plays from the next game. */
  waitingForNextGame: boolean;
}

export interface GameSummary {
  id: string;
  name: string;
  blurb: string;
  minPlayers: number;
  maxPlayers: number;
  /** About how long it runs at the room's chosen length. */
  minutes: number;
  /** False when "quick" changes nothing for this game with the players here now. */
  hasQuick: boolean;
  /** True when the game plays with no shared screen. */
  noTv: boolean;
  /**
   * False when no pack of this game's content kind exists in the room's content language, so
   * starting it always fails with "no-language-packs". A picker can use this to grey the game
   * out before the VIP ever taps it (not wired up yet — see PhoneVipControls).
   */
  hasContentInLanguage: boolean;
}

export interface PackSummary {
  id: string;
  name: string;
  rating: Rating;
  enabled: boolean;
  itemCount: number;
}

export interface Award {
  /** Game-defined id such as "best-liar"; the game's UI turns it into words. */
  id: string;
  /** Everyone who shares it (ties). */
  playerIds: PlayerId[];
  /** The number the award cites, e.g. people fooled. */
  value: number;
}

export const MAX_AWARDS = 3;

export interface GameResultSummary {
  gameId: string;
  scores: Record<PlayerId, number>;
  winnerIds: PlayerId[];
  /** False when the VIP ended the game early or too few players remained. */
  completed: boolean;
  /** Epoch ms the game ended; anchors the finale ceremony. 0 for results saved before this field existed. */
  finishedAt: number;
  /** Best first; empty when the game ended early or has no awards. */
  awards: Award[];
  /**
   * True when a deploy took this game away while the room was playing it. `completed` is false
   * and `scores` is empty: only the game itself could have read them out of its state.
   */
  gameRemoved?: true;
}

export interface ActiveGameView {
  id: string;
  /** Game-specific host or player view. Each game package exports its own view types. */
  view: unknown;
  /**
   * The host view, for a phone that has to draw the stage itself: every player's in a no-TV room,
   * and, while `canReact` is true, that of someone who joined mid-game (whose own `view` is
   * null). Null otherwise. Everything in it is already public.
   */
  stage: unknown;
  /** True while the game is on a phase players may react to; the server refuses reactions otherwise. */
  canReact: boolean;
  /** Epoch ms of the current phase deadline, or null when nothing is timed. */
  deadline: number | null;
  /** Epoch ms when `deadline` was last set to its current value; null when nothing is timed. */
  timerStartedAt: number | null;
  /**
   * Epoch ms from which the VIP may be offered "Next": the main beat of the reveal on stage has
   * landed by then. Null or absent in any phase that is not a reveal or a result.
   */
  nextAt?: number | null;
}

export interface RoomViewBase {
  code: string;
  phase: RoomPhase;
  lobbyScreen: LobbyScreen;
  players: PlayerSummary[];
  vipId: PlayerId | null;
  locked: boolean;
  games: GameSummary[];
  selectedGameId: string;
  /** Packs that apply to the selected game, with the room's on/off choice. */
  packs: PackSummary[];
  lastResult: GameResultSummary | null;
  game: ActiveGameView | null;
  /** Server clock when the view was built, so clients can correct timers for clock skew. */
  serverNow: number;
  /** False in a no-TV room: every player carries the shared stage on their own phone. */
  sharedScreen: boolean;
  /**
   * True while a host screen (`/host/<CODE>`) is connected. A game that plays on a shared
   * screen starts only while one is, so its stage has somewhere to show. This is not the
   * room's mode: that is `sharedScreen`, which never follows this flag.
   */
  hostConnected: boolean;
  /** Which packs this room draws from; set at creation from the creator's locale. */
  contentLanguage: ContentLanguage;
  options: RoomOptions;
}

export interface HostRoomView extends RoomViewBase {
  role: "host";
}

export interface PlayerRoomView extends RoomViewBase {
  role: "player";
  you: PlayerId;
}

export type RoomView = HostRoomView | PlayerRoomView;

// ---------- Client -> server ----------

const shortText = (max = 64) => z.string().max(max);

export const avatarIdSchema = z.enum(AVATARS);

/** Every message a phone or host screen may send. Parsed at the socket boundary. */
export const clientMessageSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("host-hello"), hostToken: shortText(128) }),
  z.object({ t: z.literal("join"), name: shortText(), token: shortText(128).optional() }),
  z.object({ t: z.literal("set-avatar"), avatar: avatarIdSchema }),
  z.object({ t: z.literal("pick-game"), gameId: shortText() }),
  z.object({ t: z.literal("set-pack"), packId: shortText(), enabled: z.boolean() }),
  z.object({ t: z.literal("set-locked"), locked: z.boolean() }),
  z.object({ t: z.literal("set-shared-screen"), sharedScreen: z.boolean() }),
  // Only what changed: a second tap must not carry a stale copy of the other option.
  z.object({
    t: z.literal("set-room-options"),
    length: z.enum(GAME_LENGTHS).optional(),
    pace: z.enum(GAME_PACES).optional(),
  }),
  z.object({ t: z.literal("kick"), playerId: shortText() }),
  z.object({ t: z.literal("start-game") }),
  // `phaseStartedAt` is the `timerStartedAt` the sender was looking at. With it, a skip that
  // arrives after that phase already ended does nothing instead of skipping the next one.
  z.object({ t: z.literal("skip-phase"), phaseStartedAt: z.number().optional() }),
  z.object({ t: z.literal("end-game") }),
  // The payload is JSON here; the game's own actionSchema parses it inside the room.
  z.object({ t: z.literal("game-action"), action: z.json() }),
  z.object({ t: z.literal("react"), reaction: z.enum(REACTIONS) }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

// ---------- Server -> client ----------

/**
 * Every error an error frame may carry, as runtime values rather than a bare type union.
 *
 * A union alone cannot be iterated, so each consumer ended up hand-copying the list, and a copy
 * that drifts fails quietly in the worst possible way: the client parses error frames against
 * its own list, so a code missing there makes the whole frame fail to parse and the phone shows
 * *nothing* — not even the server's English prose. `no-language-packs` went its entire life like
 * that, with translated copy already written for it, because a subset check (`satisfies
 * readonly ErrorCode[]`) cannot see an omission. Deriving the type from this array means there
 * is one list, and a new code is available to every consumer the moment it is added here.
 */
export const ERROR_CODES = [
  "bad-message",
  "room-not-found",
  "room-full",
  "room-locked",
  "name-invalid",
  "name-taken",
  "avatar-taken",
  "not-joined",
  "not-vip",
  "not-enough-players",
  // More people would be dealt in than the picked game seats.
  "too-many-players",
  // Enough people are in the room; too few of them are connected right now.
  "players-away",
  "no-language-packs",
  // The enabled packs hold too little for a game that cannot run short at this table size.
  "not-enough-prompts",
  "game-in-progress",
  "invalid-action",
  "host-token-invalid",
  "rate-limited",
  // The start did not survive: content failed to load, came back empty, or the start window
  // expired (a Durable Object restart drops the load that is in flight). The room is back in
  // the lobby and the VIP can tap Start again.
  "start-failed",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ServerMessage =
  | { t: "welcome"; role: "host" }
  | { t: "welcome"; role: "player"; playerId: PlayerId; token: string }
  | { t: "state"; view: RoomView }
  | { t: "error"; code: ErrorCode; message: string }
  /**
   * Someone reacted. Sent on its own, never as part of a view broadcast, and only to sockets
   * that draw a stage: the host screen, and phones in a no-TV room.
   */
  | { t: "reaction"; playerId: PlayerId; reaction: ReactionId }
  | { t: "kicked" };

// ---------- HTTP API ----------

export interface CreateRoomResponse {
  code: string;
  hostToken: string;
}

/**
 * Body of POST /api/rooms. Omitting `sharedScreen` (today's clients) makes a TV room.
 * Omitting `contentLanguage` (today's clients) makes an English-content room.
 */
export const createRoomRequestSchema = z.object({
  sharedScreen: z.boolean().optional(),
  contentLanguage: z.enum(CONTENT_LANGUAGES).optional(),
});

export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

export interface RoomInfoResponse {
  code: string;
  exists: boolean;
  locked: boolean;
  inGame: boolean;
  playerCount: number;
  /** False when the room is missing, locked or full. A running game still accepts joins (they wait). */
  joinable: boolean;
}

export type ApiErrorCode = "full-tonight" | "rate-limited" | "not-found" | "bad-request" | "internal";

export interface ApiErrorResponse {
  error: ApiErrorCode;
}

// ---------- Parsing untrusted client messages ----------

/**
 * The longest client frame a room parses, in characters (the same `.length` this file measures).
 * A phone that builds a frame has to keep inside it: `parseClientMessage` drops a longer one in
 * silence, so the action inside never happens. Doodle Bluff's `pendingChunks` sizes by it.
 */
export const MAX_MESSAGE_LENGTH = 4096;

function parseJson(text: string): z.core.util.JSONType | undefined {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Parses a decoded frame against the schema. `safeParse` can still throw: `z.json()` walks a
 * payload one nesting level at a time, so a deeply nested `game-action` that fits inside
 * `MAX_MESSAGE_LENGTH` overflows the stack with a `RangeError`. A frame nothing can walk is
 * a malformed frame, not a reason to fail the caller.
 */
function parseMessage(json: z.core.util.JSONType | undefined): ClientMessage | null {
  try {
    const result = clientMessageSchema.safeParse(json);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Parses a raw WebSocket frame into a ClientMessage, or returns null if it is malformed. */
export function parseClientMessage(raw: string | ArrayBuffer): ClientMessage | null {
  if (raw instanceof ArrayBuffer || raw.length > MAX_MESSAGE_LENGTH) return null;
  return parseMessage(parseJson(raw));
}

/**
 * Parses a POST /api/rooms body. A missing body, an empty body and one that is
 * not valid JSON all fall back to `{}` (a shared-screen room): an older web
 * client sends no body at all and must keep working.
 */
export function parseCreateRoomRequest(raw: string): CreateRoomRequest {
  const result = createRoomRequestSchema.safeParse(parseJson(raw));
  return result.success ? result.data : {};
}

/**
 * Format and control characters (zero-width spaces, direction marks, the BOM) plus the blank
 * glyphs Unicode files as letters or symbols (Braille blank, Hangul fillers). None of them
 * draws anything, so a name made only of them would seat a player with no visible name.
 */
const INVISIBLE_CHARS = /[\p{Cf}\p{Cc}⠀ᅟᅠㅤﾠ]/gu;

/** Whitespace or invisible characters at either end of a name. */
const EDGE_JUNK = new RegExp(`^[\\s${INVISIBLE_CHARS.source.slice(1, -1)}]+|[\\s${INVISIBLE_CHARS.source.slice(1, -1)}]+$`, "gu");

/**
 * Collapses whitespace and trims whitespace and invisible characters off both ends; returns
 * null if the name is empty, invisible or too long. An invisible mark between visible
 * characters (the joiner in an emoji sequence) stays.
 */
export function cleanPlayerName(input: string): string | null {
  const name = input.replace(/\s+/g, " ").replace(EDGE_JUNK, "");
  if (name.length === 0 || name.length > NAME_MAX_LENGTH) return null;
  return name;
}

/**
 * What makes two names "the same name": case, Unicode form and invisible characters ignored,
 * so "Dana" and "Dana" plus a zero-width space cannot take two seats that look identical.
 */
export function playerNameKey(name: string): string {
  return name
    .normalize("NFC")
    .replace(INVISIBLE_CHARS, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
