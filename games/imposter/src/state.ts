// Imposter game: constants, state and view types. Pure JSON, no classes/Map/Set.
import { z } from "zod";
import type { PlayerId } from "@opg/protocol";
import type { GraceRestore } from "@opg/sdk";

// Timing constants (the UI imports these).
export const WORDS_PER_GAME = 6;
export const QUICK_WORDS_PER_GAME = 4;
export const WORD_CHECK_MS = 8000;
/**
 * Not a clue timer — the table sets the pace and no countdown is ever shown. This is the
 * backstop for a turn that can no longer end on its own: "I'm done" is one tap on one phone,
 * and if it does not land (a dropped frame, a phone that slept, a player who walked off) the
 * turn waits forever and only the VIP can rescue it.
 *
 * Two minutes, not thirty seconds. A clue is one short phrase, so this is far past any real
 * turn — including a player who is thinking hard, who must never be skipped by it. It exists
 * to bound a stall, not to hurry anyone, and a shorter value starts cutting people off.
 */
export const CLUE_STALL_MS = 120000;

/**
 * How long the table may talk before the vote opens by itself. The VIP normally opens it; this
 * is what frees the room when they never do (a dead phone, a VIP who walked off).
 */
export const DISCUSS_MS = 90000;
/** Up to this many players, one lap of clues says too little, so everyone gives a second. */
export const TWO_LAP_MAX_PLAYERS = 5;

export const VOTE_MS = 45000;
export const REVEAL_MS = 12000;
export const LAST_CHANCE_MS = 25000;
export const RESULT_CAUGHT_MS = 14000;
export const RESULT_ESCAPED_MS = 9000;
export const RESULT_CANCELLED_MS = 6000;

/** The unmask beat: the room knows who the imposter was, so the VIP may move on. */
export const REVEAL_LANDED_MS = 9000;
/** When a result has counted its points up, on the caught and the escaped storyboards. */
export const RESULT_CAUGHT_LANDED_MS = 7000;
export const RESULT_ESCAPED_LANDED_MS = 2500;

/** When the result's main beat has landed; `caught` picks the storyboard as in `resultDurationMs`. */
export function resultLandedMs(caught: boolean | null): number {
  if (caught === true) return RESULT_CAUGHT_LANDED_MS;
  return caught === false ? RESULT_ESCAPED_LANDED_MS : 0;
}

/**
 * Result phase length. `caught` picks the caught/escaped duration; `null`
 * (a cancelled word, imposter kicked mid-word) picks the shortest one.
 */
export function resultDurationMs(caught: boolean | null): number {
 if (caught === true) return RESULT_CAUGHT_MS;
 if (caught === false) return RESULT_ESCAPED_MS;
 return RESULT_CANCELLED_MS;
}

export const TYPING_MIN_INTERVAL_MS = 150;

export const IMPOSTER_MIN_PLAYERS = 3;
export const IMPOSTER_MAX_PLAYERS = 8;
export const IMPOSTER_MINUTES = 20;
export const IMPOSTER_QUICK_MINUTES = 15;
export const MAX_GUESS_LENGTH = 40;

/** The imposter was never caught. */
export const POINTS_PER_WORD = 1000;
/** A vote for a caught imposter who then missed the crew's word. */
export const POINTS_PER_CORRECT_VOTE = 500;
/** A caught imposter who guessed the crew's word on their last chance. */
export const POINTS_LAST_CHANCE_STEAL = 500;
/** A vote for a caught imposter who then stole the word: the catch still counts. */
export const POINTS_CAUGHT_BEFORE_STEAL = 250;

export const imposterPhaseSchema = z.enum([
 "word-check",
 "clues",
 "discuss",
 "vote",
 "reveal",
 "last-chance",
 "result",
]);

export type ImposterPhase = z.infer<typeof imposterPhaseSchema>;

/** The phases the room may react to: the reveal and the result. Last chance is not one: the imposter is still typing. */
export function isReactPhase(phase: ImposterPhase): boolean {
  return phase === "reveal" || phase === "result";
}

export interface ImposterWord {
 /** Word the crew sees. */
 crew: string;
 /** Word the imposter sees. */
 decoy: string;
 imposterId: PlayerId;
 /**
  * `contentItemId` of the pair this came from; `crew` cannot stand in for it, since setup may
  * swap the words. Optional: snapshots saved before this field existed lack it.
  */
 id?: string;
}

export interface ImposterState {
 phase: ImposterPhase;
 wordIndex: number;
 words: ImposterWord[];
 /** Current roster (game players minus anyone kicked). */
 playerIds: PlayerId[];
 /** Speaking order for the current lap of clues: built at word start, rotated for lap 2. */
 clueOrder: PlayerId[];
 /** Index into clueOrder of the speaker whose turn it is. */
 clueIndex: number;
  /**
   * Epoch ms the current clue turn began. The clue phase has no deadline, so this is what
   * tells a phone a turn is fresh rather than one it reconnected into mid-way.
   */
  turnStartedAt: number;
 /** Who has spoken in the current lap, in the order they spoke. */
 doneSpeakerIds: PlayerId[];
 /**
  * Who had their turn passed without a clue in the current lap (offline, timed out, or
  * skipped by the VIP). Absent on older saves.
  */
 skippedSpeakerIds?: PlayerId[];
 /** The current word's lap of clues, 1-based. Absent before its clues and on older saves: lap 1. */
 lap?: number;
 /**
  * How many laps the current word gets, frozen when its clues start so a kick cannot add one.
  * Absent on older saves, which were dealt a single lap.
  */
 lapCount?: number;
 /** voterId -> targetId for the current word. */
 votes: Record<PlayerId, PlayerId>;
 /** targetId -> voterIds, filled when the vote closes. */
 tally: Record<PlayerId, PlayerId[]>;
 /** null before the reveal for the current word. */
 caught: boolean | null;
 /** Raw trimmed guess text from the imposter, null when they did not guess. */
 guess: string | null;
 guessCorrect: boolean | null;
 pointsThisWord: Record<PlayerId, number>;
 /** What the result on stage multiplied its awards by. Absent on saves from before 2× rounds. */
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
 /**
  * The roster the current reveal was built for, frozen when the votes closed so a kick
  * mid-reveal cannot reshuffle the ceremony. Absent outside a reveal and on older saves.
  */
 revealPlayerIds?: PlayerId[];
 /**
  * Length of the imposter's in-progress guess during last-chance, so the TV
  * can grow/shrink a row of blank tiles without ever seeing the letters.
  * Optional: snapshots saved before this field existed lack it.
  */
 guessLength?: number;
 /** `ctx.now` of the last accepted `typing` update, or null/undefined. */
 guessLengthAt?: number | null;
 /**
  * One record per word whose points were scored (never a cancelled word), used to
  * compute end-of-game awards. Optional: snapshots saved before this field existed
  * lack it.
  */
 history?: ImposterWordRecord[];
}

/** What happened in one scored word, kept for end-of-game awards. */
export interface ImposterWordRecord {
 playerIds: PlayerId[];
 imposterId: PlayerId;
 votes: Record<PlayerId, PlayerId>;
 caught: boolean;
 guessCorrect: boolean;
}

export type ImposterAction =
 | { type: "done" }
 /** The VIP ends the table talk. Ignored from anyone else. */
 | { type: "open-vote" }
 | { type: "vote"; target: PlayerId }
 | { type: "guess"; text: string }
 | { type: "typing"; length: number };

/** Which lap of clues the table is on. Null outside the clues and when there is only one lap. */
const clueLapSchema = z.object({ number: z.number(), count: z.number() }).nullable();

/** Wire shape of the host view. Parsing at the web boundary strips unknown keys. */
export const imposterHostViewSchema = z.object({
 phase: imposterPhaseSchema,
 wordNumber: z.number(),
 wordCount: z.number(),
 /** 2 while this word pays double. Absent in views from before it existed. */
 pointsMultiplier: z.number().optional(),
 playerIds: z.array(z.string()),
 clueOrder: z.array(z.string()),
 clueLap: clueLapSchema,
 currentSpeakerId: z.string().nullable(),
 doneSpeakerIds: z.array(z.string()),
 /** Speakers passed over without a clue in the current lap. Absent on older views. */
 skippedSpeakerIds: z.array(z.string()).optional(),
 votedIds: z.array(z.string()),
 totals: z.record(z.string(), z.number()),
 // From reveal on, otherwise null.
 tally: z.record(z.string(), z.array(z.string())).nullable(),
 /** The roster the reveal was built for; null outside the reveal and on older payloads. */
 revealPlayerIds: z.array(z.string()).nullable().optional(),
 imposterId: z.string().nullable(),
 caught: z.boolean().nullable(),
 decoyWord: z.string().nullable(),
 // In result only, otherwise null.
 crewWord: z.string().nullable(),
 guess: z.string().nullable(),
 guessCorrect: z.boolean().nullable(),
 pointsThisWord: z.record(z.string(), z.number()).nullable(),
 // The guess LENGTH only, during last-chance; never the letters. Null otherwise.
 guessLength: z.number().nullable(),
});

export type ImposterHostView = z.infer<typeof imposterHostViewSchema>;

/** Wire shape of a player's own view; never reveals anyone else's secrets. */
export const imposterPlayerViewSchema = z.object({
 phase: imposterPhaseSchema,
 wordNumber: z.number(),
 wordCount: z.number(),
 /** 2 while this word pays double. Absent in views from before it existed. */
 pointsMultiplier: z.number().optional(),
 /** The player's own role. Never reveals anyone else's role. */
 role: z.enum(["crew", "imposter"]),
 /** The player's own word (decoy for the imposter). */
 word: z.string().nullable(),
 clueOrder: z.array(z.string()),
 clueLap: clueLapSchema,
 currentSpeakerId: z.string().nullable(),
 isMyTurn: z.boolean(),
 /** True when this player's turn in the current lap was passed without a clue. Absent on older views. */
 myTurnSkipped: z.boolean().optional(),
 /** Epoch ms this clue turn began, so a phone can tell a fresh turn from a reconnect. */
 turnStartedAt: z.number(),
 nextSpeakerId: z.string().nullable(),
 myVote: z.string().nullable(),
 voteCandidates: z.array(z.string()),
 votedCount: z.number(),
 totals: z.record(z.string(), z.number()),
 // From reveal on, otherwise null.
 imposterId: z.string().nullable(),
 caught: z.boolean().nullable(),
 // During last-chance, otherwise null.
 isMyLastChance: z.boolean(),
 decoyWord: z.string().nullable(),
 myGuess: z.string().nullable(),
 // In result only, otherwise null.
 crewWord: z.string().nullable(),
 guess: z.string().nullable(),
 guessCorrect: z.boolean().nullable(),
 myPoints: z.number().nullable(),
});

export type ImposterPlayerView = z.infer<typeof imposterPlayerViewSchema>;
