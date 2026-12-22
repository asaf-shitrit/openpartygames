// Doodle Bluff: constants, state and view types. Pure JSON, no classes/Map/Set.
//
// Drawings use the canvas capability's stroke model from @opg/sdk, the same one the pad encodes
// with, so the rules validate exactly what a phone can send.
import { z, type ZodType } from "zod";
import type { PlayerId } from "@opg/protocol";
import {
  doodleSchema,
  MAX_STROKES_PER_DOODLE,
  strokeSchema,
  type Doodle,
  type GraceRestore,
  type Stroke,
} from "@opg/sdk";

// ---------- Timing constants ----------

/** The draw phase when everyone draws two. */
export const DRAW_MS = 130000;
/** The draw phase when everyone draws one: more time per drawing than two in DRAW_MS. */
export const DRAW_SINGLE_MS = 80000;
export const TITLE_MS = 35000;
export const VOTE_MS = 30000;
/** Fixed for every reveal, one storyboard, like Most Likely To's REVEAL_MS. */
export const REVEAL_MS = 12000;
/** Long enough to find a drawing on a phone and save it. The VIP can skip ahead, as in any phase. */
export const GALLERY_MS = 45000;
/** The points beat: the reveal has said everything, so the VIP may move on. */
export const REVEAL_LANDED_MS = 8600;
/** Long enough for every drawing to ink in and be looked at before the VIP may close it. */
export const GALLERY_LANDED_MS = 4000;

export const TITLED_MAX = 10;

/** The most players who draw two each: one more, and TITLED_MAX would leave drawings unplayed. */
const TWO_DRAWINGS_MAX_PLAYERS = TITLED_MAX / 2;

/** How many drawings each player is dealt at setup, so every one of them gets its round. */
export function drawingsPerPlayer(playerCount: number, quick = false): 1 | 2 {
  return !quick && playerCount <= TWO_DRAWINGS_MAX_PLAYERS ? 2 : 1;
}

/** How long the draw phase lasts for a room dealt at this size. */
export function drawMsFor(playerCount: number, quick = false): number {
  return drawingsPerPlayer(playerCount, quick) === 2 ? DRAW_MS : DRAW_SINGLE_MS;
}

export function shownCount(playerCount: number, quick = false): number {
  return Math.min(drawingsPerPlayer(playerCount, quick) * playerCount, TITLED_MAX);
}

export const DOODLE_MIN_PLAYERS = 3;
export const DOODLE_MAX_PLAYERS = 8;
/** Between the longest game (five players, ~15) and a full room's (~12). */
export const DOODLE_MINUTES = 13;
/** One drawing each at the tables that otherwise draw two. */
const DOODLE_QUICK_MINUTES = 8;

/** Null from six players up: everyone already draws one, so quick has nothing to take away. */
export function quickMinutes(playerCount: number): number | null {
  return drawingsPerPlayer(playerCount) === 1 ? null : DOODLE_QUICK_MINUTES;
}

export const MIN_STROKES = 1;
export const MIN_OPTIONS = 4;
export const TITLE_MAX_LENGTH = 40;

export const POINTS_TRUTH = 1000;
export const POINTS_PER_FOOL = 500;
export const POINTS_PER_FOUND = 500;

/**
 * Rules-level sanity bound on the points in one "strokes" action. It is not what makes a chunk
 * fit the wire: 400 dense points serialize past `MAX_MESSAGE_LENGTH`, and 400 one-pixel points pass
 * the frame but fail this. The pad splits on both (ui/PhoneDraw.tsx, `pendingChunks`).
 */
export const MAX_POINTS_PER_CHUNK = 400;

/** A player's drawing slots during `draw`. A room of six or more is dealt only slot 0. */
export type DrawingSlot0or1 = 0 | 1;
export const DRAWING_SLOTS: readonly DrawingSlot0or1[] = [0, 1];

export function drawingIdOf(playerId: PlayerId, slot: DrawingSlot0or1): string {
  return `${playerId}:${slot}`;
}

// ---------- Phases ----------

export const doodlePhaseSchema = z.enum(["draw", "title", "vote", "reveal", "gallery"]);

export type DoodlePhase = z.infer<typeof doodlePhaseSchema>;

/** The phases the room may react to: the reveal and the closing gallery. */
export function isReactPhase(phase: DoodlePhase): boolean {
  return phase === "reveal" || phase === "gallery";
}

export const doodleTitleErrorSchema = z.enum(["invalid", "truth", "duplicate"]);

export type DoodleTitleError = z.infer<typeof doodleTitleErrorSchema>;

// ---------- Game state ----------

/** One of the drawings made in the game. Stays in state until the gallery, shown or not. */
export interface DrawingSlot {
  artistId: PlayerId;
  promptId: string;
  /** The secret title-to-guess. Never sent to any view before that drawing's reveal. */
  prompt: string;
  houseTitles: string[];
  doodle: Doodle;
  /** Set by the artist's own "doodle-done"; deadline can close the phase without it. */
  done: boolean;
}

export interface DoodleOption {
  /** "o1", "o2", ... in shuffled display order. */
  id: string;
  text: string;
  /** The player whose title this is, or null for the truth and house titles. */
  authorId: PlayerId | null;
  isTruth: boolean;
  /** True for a house title that filled the ballot. */
  isHouse?: boolean;
}

const doodleFooledTitleSchema = z.object({
  optionId: z.string(),
  text: z.string(),
  authorId: z.string().nullable(),
  fooledIds: z.array(z.string()),
  points: z.number(),
  /** The artist's own favourite of the fakes. Absent on every other title. */
  picked: z.boolean().optional(),
  /** Its author left during the vote, so there is nobody to name and it is no house title. */
  authorLeft: z.boolean().optional(),
});

export type DoodleFooledTitle = z.infer<typeof doodleFooledTitleSchema>;

export const doodleRevealSchema = z.object({
  artistId: z.string(),
  drawingId: z.string(),
  doodle: doodleSchema,
  truthOptionId: z.string(),
  /** The real title, revealed. */
  prompt: z.string(),
  foundByIds: z.array(z.string()),
  titles: z.array(doodleFooledTitleSchema),
  /** POINTS_PER_FOUND * foundByIds.length, doubled in the last round; 0 when nobody found it, never negative. */
  artistPoints: z.number(),
});

export type DoodleReveal = z.infer<typeof doodleRevealSchema>;

/** What happened in one shown drawing's reveal, kept for end-of-game awards. */
export interface DoodleRoundRecord {
  drawingId: string;
  artistId: PlayerId;
  foundByIds: PlayerId[];
  /** `picked` marks the artist's favourite. Absent on the others, and on older saves. */
  titles: Array<{ authorId: PlayerId | null; fooledIds: PlayerId[]; picked?: boolean }>;
}

export interface DoodleState {
  phase: DoodlePhase;
  /** `ctx.now` at setup. Optional: a game saved before it existed has none. */
  startedAt?: number;
  /** Current roster (game players minus anyone kicked). */
  playerIds: PlayerId[];
  /** Every drawing made in the game, keyed by drawingId, until it is dropped (see rules.ts). */
  drawings: Record<string, DrawingSlot>;
  /** Every drawingId ever created, in player-join order; the gallery's row order. */
  drawOrder: string[];
  /** The round-robin shown-drawing order, built once when `draw` ends. */
  queueOrder: string[];
  /** How far `queueOrder` has been consumed. */
  queuePos: number;
  /** How many rounds have been started (title/vote/reveal), capped at TITLED_MAX. */
  shownCount: number;
  /**
   * The rounds the room will play: started rounds plus showable drawings still queued, capped at
   * TITLED_MAX (rules.ts, plannedRoundsOf). Recounted at each round start and after a kick.
   */
  plannedRounds: number;
  currentDrawingId: string | null;
  /** authorId -> accepted title, for the drawing currently on stage. */
  titles: Record<PlayerId, string>;
  titleErrors: Record<PlayerId, DoodleTitleError>;
  /** Built when voting starts; null before then. */
  options: DoodleOption[] | null;
  /** voterId -> optionId, for the drawing currently on stage. */
  votes: Record<PlayerId, string>;
  /**
   * The fake title the artist locked in as their favourite during the vote on stage. Secret until
   * the reveal: it would tell a voter that title is a fake. Absent on older saves.
   */
  artistPickOptionId?: string | null;
  /** Set when the vote closes; frozen (never recomputed) once set, like Most Likely To's reveal. */
  reveal: DoodleReveal | null;
  pointsThisRound: Record<PlayerId, number>;
  /** What the reveal on stage multiplied its awards by. Absent on saves from before 2× rounds. */
  pointsMultiplier?: number;
  scores: Record<PlayerId, number>;
  finished: boolean;
  /** Epoch ms of the current phase timeout; null once finished. */
  deadline: number | null;
  /**
   * Set by a grace pull-in so a returning player gets the original deadline back. Absent
   * otherwise and on older saves.
   */
  graceRestore?: GraceRestore | undefined;
  history: DoodleRoundRecord[];
}

// ---------- Actions ----------

/**
 * "strokes" appends at exactly `from`: the rules take a chunk only when `from` is the drawing's
 * current stroke count, and drop it otherwise. The phone's cursor therefore has to track the
 * room's own count, never the pad's — see `myStrokeCounts` and games/doodle-bluff/src/ui/PhoneDraw.tsx.
 *
 * "truncate" is the shrinking counterpart undo and clear need: it drops the drawing back to `to`
 * strokes, and, like "strokes", only when `from` is exactly the drawing's current stroke count.
 * That CAS check is the whole idempotency story for both action types, and it answers the
 * question that sank the first attempt at this (issue #37): what does a stale duplicate do?
 * Nothing — a replayed "strokes" or "truncate" carries a `from` that no longer matches the room's
 * count (something else landed first, an append or a truncate), so the rules drop it, same as
 * today. Unlike the reverted design, "strokes" never overwrites a suffix — it only ever appends —
 * so a stale `from: 0` chunk can no longer legitimately turn into a rewrite; shrinking is only
 * ever expressed by "truncate", gated by the same exact-count check.
 */
export type DoodleAction =
  | { type: "strokes"; drawingId: string; from: number; strokes: Stroke[] }
  | { type: "truncate"; drawingId: string; from: number; to: number }
  | { type: "doodle-done"; drawingId: string }
  | { type: "title"; text: string }
  | { type: "vote"; optionId: string }
  | { type: "artist-pick"; optionId: string };

export const doodleActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("strokes"),
    drawingId: z.string().min(1).max(128),
    from: z.int().min(0),
    strokes: z.array(strokeSchema).min(1).max(MAX_STROKES_PER_DOODLE),
  }),
  z.object({
    type: z.literal("truncate"),
    drawingId: z.string().min(1).max(128),
    /** Expected current stroke count; a stale value (anything else landed since) is a no-op. */
    from: z.int().min(0),
    /** The stroke count to drop to. Must be less than `from`: rules.ts rejects anything else. */
    to: z.int().min(0),
  }),
  z.object({ type: z.literal("doodle-done"), drawingId: z.string().min(1).max(128) }),
  z.object({ type: z.literal("title"), text: z.string().max(200) }),
  z.object({ type: z.literal("vote"), optionId: z.string().min(1).max(64) }),
  z.object({ type: z.literal("artist-pick"), optionId: z.string().min(1).max(64) }),
]) satisfies ZodType<DoodleAction>;

// ---------- Views ----------

export const doodleHostOptionSchema = z.object({ id: z.string(), text: z.string() });

export type DoodleHostOption = z.infer<typeof doodleHostOptionSchema>;

export const doodlePlayerOptionSchema = z.object({ id: z.string(), text: z.string(), mine: z.boolean() });

export type DoodlePlayerOption = z.infer<typeof doodlePlayerOptionSchema>;

/** What the artist chooses from during the vote: every fake title, in ballot order. */
export const doodleArtistPickSchema = z.object({
  options: z.array(doodleHostOptionSchema),
  pickedId: z.string().nullable(),
});

export type DoodleArtistPick = z.infer<typeof doodleArtistPickSchema>;

export const doodleGalleryEntrySchema = z.object({
  drawingId: z.string(),
  artistId: z.string(),
  doodle: doodleSchema,
  /** The real title. Safe here: the gallery only appears once the game's secrets are all spent. */
  title: z.string(),
  shown: z.boolean(),
  foundByCount: z.number().nullable(),
});

export type DoodleGalleryEntry = z.infer<typeof doodleGalleryEntrySchema>;

/** Wire shape of the host view. Never carries a title's content before the reveal. */
export const doodleHostViewSchema = z.object({
  phase: doodlePhaseSchema,
  playerIds: z.array(z.string()),
  /** Players who have finished every drawing they were dealt, during `draw`. */
  drawnIds: z.array(z.string()),
  /** Finished drawings per player, 0-2, during `draw`. Empty in every other phase. */
  drawnCounts: z.record(z.string(), z.number()),
  /**
   * Drawings each player was dealt, 1 or 2, during `draw`. Empty in every other phase, and absent
   * in views from before it existed, when everyone was dealt two.
   */
  dealtCounts: z.record(z.string(), z.number()).optional(),
  roundNumber: z.number(),
  roundCount: z.number(),
  /** 2 while this drawing pays double. Absent in views from before it existed. */
  pointsMultiplier: z.number().optional(),
  artistId: z.string().nullable(),
  doodle: doodleSchema.nullable(),
  writtenIds: z.array(z.string()),
  votedIds: z.array(z.string()),
  options: z.array(doodleHostOptionSchema).nullable(),
  reveal: doodleRevealSchema.nullable(),
  pointsThisRound: z.record(z.string(), z.number()).nullable(),
  totals: z.record(z.string(), z.number()),
  gallery: z.array(doodleGalleryEntrySchema).nullable(),
});

export type DoodleHostView = z.infer<typeof doodleHostViewSchema>;

const doodlePlayerPromptSchema = z.object({ drawingId: z.string(), prompt: z.string() });

export type DoodlePlayerPrompt = z.infer<typeof doodlePlayerPromptSchema>;

/** Wire shape of a player's own view: never another player's prompt, title or vote. */
export const doodlePlayerViewSchema = z.object({
  phase: doodlePhaseSchema,
  playerCount: z.number(),
  /**
   * When this game began. It identifies the game, so a phone files its drawing mirror under it:
   * unlike the phase timer's start it is not re-anchored when a phase is pulled in (the
   * left-player grace). Absent in views from before it existed.
   */
  gameStartedAt: z.number().optional(),
  /** The viewer's own secret prompts, one per drawing they were dealt, during `draw`. */
  myPrompts: z.array(doodlePlayerPromptSchema),
  /** drawingId -> accepted stroke count, so a reconnecting phone knows where to resume. */
  myStrokeCounts: z.record(z.string(), z.number()),
  myDone: z.record(z.string(), z.boolean()),
  drawnCount: z.number(),
  roundNumber: z.number(),
  roundCount: z.number(),
  /** 2 while this drawing pays double. Absent in views from before it existed. */
  pointsMultiplier: z.number().optional(),
  currentDrawingId: z.string().nullable(),
  isArtist: z.boolean(),
  doodle: doodleSchema.nullable(),
  myTitle: z.string().nullable(),
  titleError: doodleTitleErrorSchema.nullable(),
  titledCount: z.number(),
  options: z.array(doodlePlayerOptionSchema).nullable(),
  myVote: z.string().nullable(),
  votedCount: z.number(),
  /**
   * The current artist's own, during `vote`; null for everyone else and in every other phase.
   * Absent in views from before it existed.
   */
  artistPick: doodleArtistPickSchema.nullable().optional(),
  reveal: doodleRevealSchema.nullable(),
  myPoints: z.number().nullable(),
  totals: z.record(z.string(), z.number()),
  /**
   * Every drawing, during `gallery`, for saving one as a picture. Null in every other phase and in
   * a no-TV room, where the phone's `stage` already carries them. Absent in views from before it
   * existed.
   */
  gallery: z.array(doodleGalleryEntrySchema).nullable().optional(),
});

export type DoodlePlayerView = z.infer<typeof doodlePlayerViewSchema>;
