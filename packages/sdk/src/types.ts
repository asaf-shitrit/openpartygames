// Game SDK contract. Games are pure, deterministic state machines: no I/O, no Date.now(),
// no Math.random(). All state is plain JSON so a Room Durable Object can persist it after
// every change and resume after a deploy or hibernation.

import type {
  Award,
  AvatarId,
  ClientMessage,
  ContentLanguage,
  ErrorCode,
  HostRoomView,
  PlayerId,
  PlayerRoomView,
  Rating,
  RoomOptions,
  ServerMessage,
} from "@opg/protocol";
import type { ZodType, z } from "zod";

// ---------- Randomness ----------

/** Seeded, serializable RNG. Implementations must be deterministic for a given seed. */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Returns a new shuffled array; does not mutate the input. */
  shuffle<T>(items: readonly T[]): T[];
  /** Picks one element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
}

// ---------- Content ----------

export interface WordPair {
  /** Word every crew member sees, e.g. "giraffe". */
  crew: string;
  /** Similar word only the imposter sees, e.g. "zebra". */
  decoy: string;
}

export interface Fact {
  id: string;
  /** Prompt with exactly one blank written as "____" (four underscores). */
  prompt: string;
  answer: string;
  /** Other spellings that also count as the real answer (for catching players who type the truth). */
  alternates: string[];
  /** House lies used when too few players submitted. */
  decoys: string[];
  source: { title: string; url: string };
}

/** One "Who's most likely to …?" prompt; `prompt` finishes it, e.g. "adopt a dozen cats". */
export interface Superlative {
  id: string;
  prompt: string;
}

/** One thing to draw, e.g. "a cat riding a skateboard". */
export interface DrawingPrompt {
  id: string;
  prompt: string;
  /** House titles used to top up a thin ballot when too few players titled the drawing. */
  houseTitles: string[];
}

export interface WordPairContent {
  kind: "word-pairs";
  items: WordPair[];
}

export interface FactContent {
  kind: "facts";
  items: Fact[];
}

export interface SuperlativeContent {
  kind: "superlatives";
  items: Superlative[];
}

export interface DrawingPromptContent {
  kind: "drawing-prompts";
  items: DrawingPrompt[];
}

/**
 * Every content payload. Adding a kind here makes each per-kind table fail
 * typecheck until it has an entry.
 */
export type GameContent =
  | WordPairContent
  | FactContent
  | SuperlativeContent
  | DrawingPromptContent;

export type ContentKind = GameContent["kind"];

/** One item of any content payload. */
export type ContentItem = GameContent["items"][number];

/** The content payload of one kind. */
export type ContentOf<K extends ContentKind> = Extract<GameContent, { kind: K }>;

export interface PackMeta {
  id: string;
  name: string;
  kind: ContentKind;
  rating: Rating;
  language: string;
  itemCount: number;
}

/** Async content access, implemented by the Worker (D1) and by tests (in memory). */
export interface ContentSource {
  listPacks(): Promise<PackMeta[]>;
  /** Merged items from the given packs. */
  loadContent(kind: ContentKind, packIds: string[]): Promise<GameContent>;
}

// ---------- Games ----------

export interface GamePlayer {
  id: PlayerId;
  name: string;
  avatar: AvatarId | null;
}

export interface GameContext<C extends GameContent = GameContent> {
  /** Players in this game, in join order. Fixed for the whole game except removals. */
  players: readonly GamePlayer[];
  /** Players whose phone is connected right now (a subset of players). Use it to skip absent speakers or end a phase early. */
  connectedIds: readonly PlayerId[];
  /**
   * The room's current VIP, for an action only they may take. RoomCore always sets it, and hands
   * the role on when a VIP stays away, so a phase that waits for them still needs a deadline.
   * They may not be in `players`: a late joiner can be the VIP. Optional so a context built by
   * hand (a test, a script) can leave it out; treat that as no VIP.
   */
  vipId?: PlayerId | null;
  rng: Rng;
  /** Epoch ms. */
  now: number;
  content: C;
  /**
   * The room's length and pace. They change only in the lobby, so they hold for a whole game.
   * RoomCore always sets it; a context built by hand may leave it out, which means the defaults.
   * Read it through `isQuick`, `inputMs` and `revealMs`.
   */
  options?: RoomOptions;
}

export interface ViewContext {
  now: number;
  /**
   * False in a room with no shared screen, where every phone also gets the host view as its
   * `stage`: a player view need not repeat what is on it. Absent means nobody said.
   */
  sharedScreen?: boolean;
}

export interface GameDefinition<State, Action, HostView, PlayerView, C extends GameContent = GameContent> {
  id: string;
  name: string;
  blurb: string;
  minPlayers: number;
  maxPlayers: number;
  /** Approximate length of a standard game, shown in the game picker. */
  minutes: number;
  /**
   * The same for a "quick" game with this many players, or null when quick plays no differently.
   * A game without it has no quick version.
   */
  quickMinutes?(playerCount: number): number | null;
  contentKind: C["kind"];

  /**
   * How many content items one game with this many players deals. RoomCore hands `setup` at
   * least this many when the enabled packs hold them, recycling already played items only when
   * too few unplayed ones are left. Defaults to 1.
   */
  itemsNeeded?(playerCount: number, options?: RoomOptions): number;
  /**
   * True when `setup` cannot run on fewer than `itemsNeeded` items. RoomCore then refuses the
   * start with "not-enough-prompts". Without it a thin selection of packs is handed over as it
   * is, and `setup` must make a shorter game of it: a state that is already over is never right.
   */
  requiresAllItems?: boolean;
  /**
   * The `contentItemId` of every item `setup` dealt into this state, so the room's next games
   * can avoid them. RoomCore reads it once, right after `setup`. A game without it repeats freely.
   */
  usedContentIds?(state: State): readonly string[];
  setup(ctx: GameContext<C>): State;
  /** Schema for untrusted action payloads from phones. RoomCore drops anything that fails it. */
  actionSchema: ZodType<Action>;
  /** Apply a player's action. Return the same state object when the action is not allowed right now. */
  onAction(state: State, playerId: PlayerId, action: Action, ctx: GameContext<C>): State;
  /** Epoch ms when the current phase times out, or null. */
  nextDeadline(state: State): number | null;
  /**
   * How far into the current phase, in ms, its main beat has landed, so the VIP can be offered
   * "Next". Null (or no hook) in any phase that is not a reveal or a result.
   */
  nextAfterMs?(state: State): number | null;
  /** Called when now >= nextDeadline(state), or when the VIP skips the phase. */
  onDeadline(state: State, ctx: GameContext<C>): State;
  /** A player was kicked mid-game. ctx.players no longer contains them. */
  onPlayerRemoved(state: State, playerId: PlayerId, ctx: GameContext<C>): State;
  /**
   * A player's connection flipped (ctx.connectedIds changed) while this game is running.
   * Return the same state object when nothing should happen. Optional: most games have no
   * phase that depends on who is connected right now, so it defaults to a no-op.
   */
  onPlayersChanged?(state: State, ctx: GameContext<C>): State;
  hostView(state: State, ctx: ViewContext): HostView;
  /** Must never include another player's secrets. */
  playerView(state: State, playerId: PlayerId, ctx: ViewContext): PlayerView;
  isOver(state: State): boolean;
  scores(state: State): Record<PlayerId, number>;
  /** Bot policy for tests: the action a reasonable player would send now, or null to wait. */
  bot(view: PlayerView, rng: Rng): Action | null;
  /** End-of-game awards, best first. Called only when the game completes normally. */
  awards?(state: State): Award[];
  /** True when the game plays with no shared screen. Default false: no-TV support is opt-in. */
  noTv?: boolean;
  /**
   * True while players may react and someone who joined mid-game may watch the stage: reveals,
   * replays, galleries. Leave a phase out when anyone still has a secret to type or a vote to
   * cast. A game without it takes no reactions.
   */
  canReact?(state: State): boolean;
}

/**
 * A game with its type parameters erased, for registries that hold several games.
 * GameDefinition uses method syntax, so every concrete game is assignable here.
 * Actions stay JSON because they travel inside a game-action message.
 */
export type AnyGame = GameDefinition<unknown, z.core.util.JSONType, unknown, unknown>;

// ---------- Room engine ----------

/** Who sent a message to the room. "anonymous" is a socket that has not joined yet. */
export type Caller = { kind: "host" } | { kind: "player"; playerId: PlayerId } | { kind: "anonymous" };

/**
 * A message that may change the room. A reaction is not one: it never touches room state, so
 * the adapter relays it without going through `handle`, a snapshot or an alarm.
 */
export type RoomCommand = Exclude<ClientMessage, { t: "react" }>;

export type RoomEffect =
  /**
   * Adapter must load content, then call room.beginGame(content, now, startId), or
   * room.abortStart(now, startId) when the load fails.
   */
  | { type: "load-content"; kind: ContentKind; packIds: string[]; startId: number }
  /** Adapter must close every socket attached to this player. */
  | { type: "disconnect-player"; playerId: PlayerId }
  /**
   * Adapter must send this error to every socket of these players. `HandleResult.reply`
   * only reaches whoever sent the current message, so anything the room decides on its
   * own — a start that timed out, content that failed to load — has no caller to answer
   * and must address its audience explicitly.
   */
  | { type: "notify-error"; playerIds: PlayerId[]; code: ErrorCode; message: string }
  /** For anonymous match stats. */
  | { type: "game-finished"; gameId: string; playerCount: number; durationMs: number; completed: boolean };

export interface HandleResult {
  /** Messages for the caller only (welcome, errors). */
  reply: ServerMessage[];
  effects: RoomEffect[];
  /** True when any view may have changed: the adapter persists the snapshot and rebroadcasts views. */
  changed: boolean;
}

/** Opaque, versioned room state. Adapters persist it as-is; only restoreRoom reads `data`. */
export interface RoomSnapshot {
  version: 1;
  /** JSON-encoded engine state. */
  data: string;
}

export interface RoomCore {
  readonly code: string;
  /** Replace the pack catalog (loaded by the adapter at startup). Packs default on for family/teen, off for adult. */
  setPackCatalog(packs: PackMeta[], now: number): HandleResult;
  handle(caller: Caller, message: RoomCommand, now: number): HandleResult;
  /** Whether this player may react right now. Reads only: reacting changes nothing in the room. */
  canReact(playerId: PlayerId): boolean;
  /** Whether this caller's screen draws the shared stage, and so shows everyone's reactions. */
  drawsStage(caller: Caller): boolean;
  /**
   * Continue a "load-content" effect, named by its `startId`. A load can outlive its start (the
   * room gave up on it, and the VIP may have started another), so one for any start but the
   * pending one does nothing.
   */
  beginGame(content: GameContent, now: number, startId: number): HandleResult;
  /** Content failed to load: return to lobby. Ignores an old start's failure, as `beginGame` does. */
  abortStart(now: number, startId: number): HandleResult;
  /**
   * Called once on a restored room. A "load-content" effect lives only in the adapter's
   * memory, so a restart between the snapshot and the content arriving leaves the room
   * saved as "starting" with nothing in flight. This re-issues the effect, or gives up
   * and returns to the lobby when the start window has already passed.
   *
   * It also returns a room to the lobby when the game it is playing is not in `games` any more,
   * with a `lastResult` marked `gameRemoved`.
   */
  resumeStart(now: number): HandleResult;
  /** Process any deadlines at or before now. */
  tick(now: number): HandleResult;
  setConnected(playerId: PlayerId, connected: boolean, now: number): HandleResult;
  setHostConnected(connected: boolean, now: number): HandleResult;
  nextDeadline(): number | null;
  hostView(now: number): HostRoomView;
  playerView(playerId: PlayerId, now: number): PlayerRoomView;
  playerIds(): PlayerId[];
  /** Connected players dealt into the running game, whom it may be waiting for; none in the lobby. */
  playingIds(): PlayerId[];
  snapshot(): RoomSnapshot;
  /**
   * No host or player connected since the given time, and nothing left that could still
   * move on its own: the room is in the lobby, or stuck in a start whose window has passed.
   */
  isIdleSince(now: number, idleMs: number): boolean;
  /** Epoch ms at which the room will have been empty for `idleMs`; null while anyone is connected. */
  idleAt(idleMs: number): number | null;
}

export interface CreateRoomOptions {
  code: string;
  hostToken: string;
  games: AnyGame[];
  /** Seed for game randomness (imposter choice, shuffles). */
  seed: number;
  now: number;
  /** Unguessable id/token generator. The Worker passes crypto.randomUUID; tests pass a counter. */
  newToken: () => string;
  /** False for a no-TV room, where every player's own phone carries the shared stage. Defaults to true. */
  sharedScreen?: boolean;
  /** Which packs the room draws from. Defaults to "en". */
  contentLanguage?: ContentLanguage;
}

// ---------- Testing ----------

export interface PlaythroughOptions {
  game: AnyGame;
  content: GameContent;
  players: number;
  seed: number;
  /** Disconnect one bot mid-game and rejoin it with its token; asserts the seat and score survive. */
  disconnectRejoin?: boolean;
  maxSteps?: number;
  /** False for a no-TV room. Defaults to true, same as CreateRoomOptions. */
  sharedScreen?: boolean;
  /** What the VIP picks in the lobby before starting. Omitted, they touch nothing. */
  options?: Partial<RoomOptions>;
}

export interface PlaythroughResult {
  finished: boolean;
  steps: number;
  scores: Record<PlayerId, number>;
  winnerIds: PlayerId[];
  awards: Award[];
  rejoinedPlayerId: PlayerId | null;
  /** Whether a host screen is connected when the game ends. A no-TV room never has one. */
  hostConnected: boolean;
  log: string[];
}
