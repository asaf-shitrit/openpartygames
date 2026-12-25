import { z, type ZodType } from "zod";
// Imposter: pure, deterministic GameDefinition. No I/O, no Date.now, no Math.random.
import {
  addPoints,
  contentItemId,
  everyoneDone,
  graceDeadline,
  inputMs,
  isQuick,
  pullInDeadline,
  restoreDeadline,
  survivingVotes,
  withoutKey,
} from "@opg/sdk";
import type {
  GameContext,
  GameDefinition,
  PhaseWait,
  Rng,
  WordPairContent,
} from "@opg/sdk";
import type { PlayerId, RoomOptions } from "@opg/protocol";
import {
  buildClueOrder,
  currentMultiplier,
  isCaught,
  isStealingGuess,
  lapsFor,
  nextLapOrder,
  scoreWord,
  tallyVotes,
} from "./rules";
import {
  IMPOSTER_MAX_PLAYERS,
  IMPOSTER_MIN_PLAYERS,
  IMPOSTER_MINUTES,
  IMPOSTER_QUICK_MINUTES,
  LAST_CHANCE_MS,
  MAX_GUESS_LENGTH,
  QUICK_WORDS_PER_GAME,
  REVEAL_LANDED_MS,
  REVEAL_MS,
  TYPING_MIN_INTERVAL_MS,
  CLUE_STALL_MS,
  DISCUSS_MS,
  VOTE_MS,
  WORD_CHECK_MS,
  WORDS_PER_GAME,
  resultDurationMs,
  resultLandedMs,
  isReactPhase,
  type ImposterAction,
  type ImposterHostView,
  type ImposterPhase,
  type ImposterPlayerView,
  type ImposterState,
  type ImposterWord,
  type ImposterWordRecord,
} from "./state";
import { buildHostView, buildPlayerView } from "./views";
import { imposterAwards } from "./awards";

export type {
  ImposterAction,
  ImposterHostView,
  ImposterPhase,
  ImposterPlayerView,
  ImposterState,
  ImposterWord,
  ImposterWordRecord,
} from "./state";
export { imposterAwards } from "./awards";
export {
  CLUE_STALL_MS,
  DISCUSS_MS,
  IMPOSTER_MAX_PLAYERS,
  IMPOSTER_MIN_PLAYERS,
  IMPOSTER_MINUTES,
  LAST_CHANCE_MS,
  MAX_GUESS_LENGTH,
  POINTS_CAUGHT_BEFORE_STEAL,
  POINTS_LAST_CHANCE_STEAL,
  POINTS_PER_CORRECT_VOTE,
  POINTS_PER_WORD,
  QUICK_WORDS_PER_GAME,
  RESULT_CANCELLED_MS,
  RESULT_CAUGHT_MS,
  RESULT_ESCAPED_MS,
  REVEAL_MS,
  TYPING_MIN_INTERVAL_MS,
  VOTE_MS,
  WORD_CHECK_MS,
  WORDS_PER_GAME,
  resultDurationMs,
  imposterHostViewSchema,
  imposterPlayerViewSchema,
} from "./state";
export { buildClueOrder, isCloseGuess, normalizeAnswer } from "./rules";

type Ctx = GameContext<WordPairContent>;

// ---------- Setup ----------

function pickImposter(
  rng: Rng,
  playerIds: readonly PlayerId[],
  avoid: PlayerId | null,
): PlayerId {
  if (avoid !== null && playerIds.length > 1) {
    const eligible = playerIds.filter((id) => id !== avoid);
    return rng.pick(eligible);
  }
  return rng.pick(playerIds);
}

function wordsFor(options: RoomOptions | undefined): number {
  return isQuick(options) ? QUICK_WORDS_PER_GAME : WORDS_PER_GAME;
}

export function setup(ctx: Ctx): ImposterState {
  const playerIds = ctx.players.map((p) => p.id);
  const picks = ctx.rng
    .shuffle(ctx.content.items)
    .slice(0, Math.min(wordsFor(ctx.options), ctx.content.items.length));
  const words: ImposterWord[] = [];
  let previousImposter: PlayerId | null = null;
  for (const pair of picks) {
    const swap = ctx.rng.int(2) === 1;
    const imposterId = pickImposter(ctx.rng, playerIds, previousImposter);
    previousImposter = imposterId;
    words.push({
      crew: swap ? pair.decoy : pair.crew,
      decoy: swap ? pair.crew : pair.decoy,
      imposterId,
      id: contentItemId(pair),
    });
  }
  const nextScores: Record<PlayerId, number> = {};
  for (const id of playerIds) nextScores[id] = 0;
  return {
    phase: "word-check",
    wordIndex: 0,
    words,
    playerIds,
    clueOrder: words.length === 0 ? [] : buildClueOrder(playerIds, 0),
    clueIndex: 0,
    turnStartedAt: 0,
    doneSpeakerIds: [],
    skippedSpeakerIds: [],
    votes: {},
    tally: {},
    caught: null,
    guess: null,
    guessCorrect: null,
    pointsThisWord: {},
    scores: nextScores,
    finished: false,
    deadline: ctx.now + WORD_CHECK_MS,
    guessLength: 0,
    guessLengthAt: null,
  };
}

/** Ids of the pairs dealt; a word from a save older than `id` has none to give. */
function usedContentIds(state: ImposterState): string[] {
  return state.words.flatMap((word) => (word.id === undefined ? [] : [word.id]));
}

// ---------- Parsing ----------

export const imposterActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("open-vote") }),
  z.object({ type: z.literal("vote"), target: z.string().min(1).max(128) }),
  z.object({
    type: z.literal("guess"),
    text: z.string().trim().min(1).max(MAX_GUESS_LENGTH),
  }),
  z.object({
    type: z.literal("typing"),
    length: z.number().int().min(0).max(MAX_GUESS_LENGTH),
  }),
]) satisfies ZodType<ImposterAction>;

// ---------- Phase transitions ----------

function startClues(state: ImposterState, ctx: Ctx): ImposterState {
  const base: ImposterState = {
    ...state,
    phase: "clues",
    lap: 1,
    lapCount: lapsFor(state.playerIds.length),
    doneSpeakerIds: [],
    skippedSpeakerIds: [],
  };
  const { index, skippedSpeakerIds } = findSpeaker(base, ctx, 0);
  if (index === -1) return startVote(state, ctx);
  // The table sets the pace: no countdown is shown, and a turn normally ends on "I'm done",
  // a VIP skip, or the speaker staying disconnected past a short grace (see onPlayersChanged).
  // The deadline is otherwise only a backstop for a tap that never lands — see CLUE_STALL_MS.
  return startTurn({ ...base, skippedSpeakerIds }, index, ctx);
}

/** Table talk between the last clue and the ballot. The VIP ends it; the deadline is the backstop. */
function startDiscuss(state: ImposterState, ctx: Ctx): ImposterState {
  return { ...state, phase: "discuss", deadline: ctx.now + DISCUSS_MS };
}

function startVote(state: ImposterState, ctx: Ctx): ImposterState {
  return { ...state, phase: "vote", deadline: ctx.now + inputMs(VOTE_MS, ctx) };
}

function startReveal(state: ImposterState, ctx: Ctx): ImposterState {
  const word = state.words[state.wordIndex];
  const tally = tallyVotes(state.votes);
  const caught =
    word === undefined
      ? false
      : isCaught(tally, word.imposterId, state.playerIds);
  return {
    ...state,
    phase: "reveal",
    tally,
    caught,
    revealPlayerIds: [...state.playerIds],
    deadline: ctx.now + REVEAL_MS,
  };
}

function startLastChance(state: ImposterState, ctx: Ctx): ImposterState {
  return {
    ...state,
    phase: "last-chance",
    deadline: ctx.now + inputMs(LAST_CHANCE_MS, ctx),
    guessLength: 0,
    guessLengthAt: null,
  };
}

function resultWithoutWord(state: ImposterState, ctx: Ctx): ImposterState {
  return {
    ...state,
    phase: "result",
    pointsThisWord: {},
    deadline: ctx.now + resultDurationMs(state.caught),
  };
}

/** Records what happened for this scored word, for end-of-game awards. */
function recordWordHistory(
  state: ImposterState,
  word: ImposterWord,
): ImposterWordRecord[] {
  const record: ImposterWordRecord = {
    playerIds: [...state.playerIds],
    imposterId: word.imposterId,
    votes: { ...state.votes },
    caught: state.caught === true,
    guessCorrect: state.guessCorrect === true,
  };
  return [...(state.history ?? []), record];
}

function addWordPoints(
  state: ImposterState,
  ctx: Ctx,
  word: ImposterWord,
): ImposterState {
  const pointsMultiplier = currentMultiplier(state);
  const points = scoreWord(
    word,
    { caught: state.caught, guessCorrect: state.guessCorrect, multiplier: pointsMultiplier },
    state.tally,
    state.playerIds,
  );
  return {
    ...state,
    phase: "result",
    pointsThisWord: points,
    pointsMultiplier,
    scores: addPoints(state.scores, points),
    deadline: ctx.now + resultDurationMs(state.caught),
    history: recordWordHistory(state, word),
  };
}

function startResult(state: ImposterState, ctx: Ctx): ImposterState {
  const word = state.words[state.wordIndex];
  if (word === undefined) return resultWithoutWord(state, ctx);
  return addWordPoints(state, ctx, word);
}

function startNextWord(state: ImposterState, ctx: Ctx): ImposterState {
  const words = repairNextWordImposter(state, ctx);
  const nextIndex = state.wordIndex + 1;
  const word = words[nextIndex];
  if (word === undefined) return { ...state, finished: true, deadline: null };
  return {
    ...state,
    words,
    phase: "word-check",
    wordIndex: nextIndex,
    clueOrder: buildClueOrder(state.playerIds, nextIndex),
    clueIndex: 0,
    turnStartedAt: 0,
    doneSpeakerIds: [],
    skippedSpeakerIds: [],
    votes: {},
    tally: {},
    caught: null,
    guess: null,
    guessCorrect: null,
    pointsThisWord: {},
    deadline: ctx.now + WORD_CHECK_MS,
    guessLength: 0,
    guessLengthAt: null,
    revealPlayerIds: undefined,
  };
}

/**
 * The next word, with its imposter re-picked when that player has left: a departed
 * imposter would leave the word with nobody holding the decoy.
 */
function repairNextWordImposter(
  state: ImposterState,
  ctx: Ctx,
): ImposterWord[] {
  const index = state.wordIndex + 1;
  const word = state.words[index];
  if (word === undefined) return state.words;
  if (state.playerIds.includes(word.imposterId)) return state.words;
  if (state.playerIds.length === 0) return state.words;
  const previous = state.words[index - 1]?.imposterId ?? null;
  const imposterId = pickImposter(ctx.rng, state.playerIds, previous);
  return state.words.map((entry, at) =>
    at === index ? { ...entry, imposterId } : entry,
  );
}

function skippedOf(state: ImposterState): PlayerId[] {
  return state.skippedSpeakerIds ?? [];
}

function appendUnique(ids: readonly PlayerId[], id: PlayerId | undefined): PlayerId[] {
  if (id === undefined || ids.includes(id)) return [...ids];
  return [...ids, id];
}

function hasTurnEnded(
  state: ImposterState,
  id: PlayerId,
  skipped: readonly PlayerId[],
): boolean {
  return state.doneSpeakerIds.includes(id) || skipped.includes(id);
}

/**
 * Finds the next connected speaker at or after `startIndex`, recording anyone passed over
 * because their phone is offline into `skippedSpeakerIds`.
 */
function findSpeaker(
  state: ImposterState,
  ctx: Ctx,
  startIndex: number,
) {
  const skipped = [...skippedOf(state)];
  for (let i = startIndex; i < state.clueOrder.length; i += 1) {
    const id = state.clueOrder[i];
    if (id === undefined || hasTurnEnded(state, id, skipped)) continue;
    if (ctx.connectedIds.includes(id)) return { index: i, skippedSpeakerIds: skipped };
    skipped.push(id);
  }
  return { index: -1, skippedSpeakerIds: skipped };
}

/** Hands the turn to the speaker at `index`, with a fresh backstop. */
function startTurn(state: ImposterState, index: number, ctx: Ctx): ImposterState {
  return {
    ...state,
    clueIndex: index,
    turnStartedAt: ctx.now,
    deadline: ctx.now + CLUE_STALL_MS,
  };
}

/** Moves from `startIndex` to the next connected speaker, or ends the lap if none remain. */
function moveToNextSpeaker(
  state: ImposterState,
  ctx: Ctx,
  startIndex: number,
): ImposterState {
  const { index, skippedSpeakerIds } = findSpeaker(state, ctx, startIndex);
  const nextState: ImposterState = { ...state, skippedSpeakerIds };
  return index === -1 ? endLap(nextState, ctx) : startTurn(nextState, index, ctx);
}

/** Nobody is left to speak this lap: start the next one, or let the table talk after the last. */
function endLap(state: ImposterState, ctx: Ctx): ImposterState {
  const lap = state.lap ?? 1;
  if (lap >= (state.lapCount ?? 1)) return startDiscuss(state, ctx);
  const nextLap: ImposterState = {
    ...state,
    lap: lap + 1,
    clueOrder: nextLapOrder(state.clueOrder, state.doneSpeakerIds, ctx.connectedIds),
    doneSpeakerIds: [],
    skippedSpeakerIds: [],
  };
  const { index, skippedSpeakerIds } = findSpeaker(nextLap, ctx, 0);
  const settled: ImposterState = { ...nextLap, skippedSpeakerIds };
  return index === -1 ? startDiscuss(settled, ctx) : startTurn(settled, index, ctx);
}

/** Ends the current speaker's turn after they gave a clue, and moves on. */
function completeSpeaker(state: ImposterState, ctx: Ctx): ImposterState {
  const speaker = state.clueOrder[state.clueIndex];
  const doneSpeakerIds = appendUnique(state.doneSpeakerIds, speaker);
  return moveToNextSpeaker({ ...state, doneSpeakerIds }, ctx, state.clueIndex + 1);
}

/** Passes the current speaker's turn without a clue (offline grace, stall timeout, or VIP skip). */
function skipSpeaker(state: ImposterState, ctx: Ctx): ImposterState {
  const speaker = state.clueOrder[state.clueIndex];
  const skippedSpeakerIds = appendUnique(skippedOf(state), speaker);
  return moveToNextSpeaker({ ...state, skippedSpeakerIds }, ctx, state.clueIndex + 1);
}

/** The vote waits for a vote from every player. */
function voteWait(state: ImposterState): PhaseWait {
  return { playerIds: state.playerIds, isDone: (id) => state.votes[id] !== undefined };
}

/**
 * Closes the vote once everyone has voted. When only players who are not connected are
 * missing it does not close at once (a locked phone must keep its vote): it pulls the
 * deadline in to LEFT_PLAYER_GRACE_MS instead, so a returning player can still count.
 */
function settleVote(state: ImposterState, ctx: Ctx): ImposterState {
  const wait = voteWait(state);
  return everyoneDone(wait) ? startReveal(state, ctx) : graceDeadline(state, wait, ctx);
}

// ---------- GameDefinition hooks ----------

function applyDone(
  state: ImposterState,
  playerId: PlayerId,
  ctx: Ctx,
): ImposterState {
  if (state.phase !== "clues") return state;
  if (state.clueOrder[state.clueIndex] !== playerId) return state;
  return completeSpeaker(state, ctx);
}

function applyOpenVote(
  state: ImposterState,
  playerId: PlayerId,
  ctx: Ctx,
): ImposterState {
  if (state.phase !== "discuss" || playerId !== ctx.vipId) return state;
  return startVote(state, ctx);
}

function applyVote(
  state: ImposterState,
  playerId: PlayerId,
  target: PlayerId,
  ctx: Ctx,
): ImposterState {
  if (state.phase !== "vote") return state;
  if (!state.playerIds.includes(playerId)) return state;
  if (state.votes[playerId] !== undefined) return state; // one vote only
  if (target === playerId) return state;
  if (!state.playerIds.includes(target)) return state;
  const votes = { ...state.votes, [playerId]: target };
  return settleVote({ ...state, votes }, ctx);
}

function applyGuess(
  state: ImposterState,
  playerId: PlayerId,
  text: string,
  ctx: Ctx,
): ImposterState {
  if (state.phase !== "last-chance") return state;
  const word = state.words[state.wordIndex];
  if (word === undefined || word.imposterId !== playerId) return state;
  if (state.guess !== null) return state; // one guess only
  const guessCorrect = isStealingGuess(text, word);
  return startResult({ ...state, guess: text, guessCorrect }, ctx);
}

/** True once enough time has passed since the last accepted typing update. */
function typingIntervalElapsed(state: ImposterState, ctx: Ctx): boolean {
  const at = state.guessLengthAt;
  if (at === null || at === undefined) return true;
  return ctx.now - at >= TYPING_MIN_INTERVAL_MS;
}

/**
 * Records the imposter's in-progress guess LENGTH only, throttled to at most
 * one accepted update per `TYPING_MIN_INTERVAL_MS`. Never touches letters.
 */
function applyTyping(
  state: ImposterState,
  playerId: PlayerId,
  length: number,
  ctx: Ctx,
): ImposterState {
  if (state.phase !== "last-chance") return state;
  const word = state.words[state.wordIndex];
  if (word === undefined || word.imposterId !== playerId) return state;
  if (state.guess !== null) return state;
  if (length === (state.guessLength ?? 0)) return state;
  if (!typingIntervalElapsed(state, ctx)) return state;
  return { ...state, guessLength: length, guessLengthAt: ctx.now };
}

export function onAction(
  state: ImposterState,
  playerId: PlayerId,
  action: ImposterAction,
  ctx: Ctx,
): ImposterState {
  if (state.finished) return state;
  if (action.type === "done") return applyDone(state, playerId, ctx);
  if (action.type === "open-vote") return applyOpenVote(state, playerId, ctx);
  if (action.type === "vote")
    return applyVote(state, playerId, action.target, ctx);
  if (action.type === "typing")
    return applyTyping(state, playerId, action.length, ctx);
  return applyGuess(state, playerId, action.text, ctx);
}

export function nextDeadline(state: ImposterState): number | null {
  return state.deadline;
}

/** When the reveal or result on stage has landed; null while anyone still has something to do. */
function nextAfterMs(state: ImposterState): number | null {
  if (state.phase === "reveal") return REVEAL_LANDED_MS;
  return state.phase === "result" ? resultLandedMs(state.caught) : null;
}

function resumeAfterReveal(state: ImposterState, ctx: Ctx): ImposterState {
  return state.caught === true
    ? startLastChance(state, ctx)
    : startResult(state, ctx);
}

function resolveLastChance(state: ImposterState, ctx: Ctx): ImposterState {
  // A missing guess counts as wrong.
  return startResult(
    { ...state, guessCorrect: state.guessCorrect ?? false },
    ctx,
  );
}

type DeadlineHandler = (state: ImposterState, ctx: Ctx) => ImposterState;

const DEADLINE_HANDLERS = {
  "word-check": startClues,
  clues: skipSpeaker,
  discuss: startVote,
  vote: startReveal,
  reveal: resumeAfterReveal,
  "last-chance": resolveLastChance,
  result: startNextWord,
} satisfies Record<ImposterPhase, DeadlineHandler>;

export function onDeadline(state: ImposterState, ctx: Ctx): ImposterState {
  if (state.finished) return state;
  return DEADLINE_HANDLERS[state.phase](state, ctx);
}

/**
 * Keep reveal/result tallies consistent with the surviving votes. `caught` stays
 * frozen at the reveal so a kick cannot retroactively change the outcome.
 */
function survivingTally(
  state: ImposterState,
  votes: Record<PlayerId, PlayerId>,
) {
  if (
    state.phase !== "reveal" &&
    state.phase !== "last-chance" &&
    state.phase !== "result"
  ) {
    return {};
  }
  return tallyVotes(votes);
}

/** No imposter means the word cannot be played out: result with no points. */
function cancelWord(base: ImposterState, ctx: Ctx): ImposterState {
  const zero: Record<PlayerId, number> = {};
  for (const id of base.playerIds) zero[id] = 0;
  return {
    ...base,
    phase: "result",
    tally: {},
    caught: null,
    guess: null,
    guessCorrect: null,
    pointsThisWord: zero,
    pointsMultiplier: 1,
    deadline: ctx.now + resultDurationMs(null),
  };
}

/** Re-anchors the clue turn after a roster change. */
function resumeClues(
  base: ImposterState,
  state: ImposterState,
  playerId: PlayerId,
  ctx: Ctx,
): ImposterState {
  const speaker = state.clueOrder[state.clueIndex];
  if (speaker !== undefined && playerId !== speaker) {
    const index = base.clueOrder.indexOf(speaker);
    return index === -1 ? base : { ...base, clueIndex: index };
  }
  // The speaker was kicked: resume from where they sat.
  const startIndex = state.clueOrder
    .slice(0, state.clueIndex)
    .filter((id) => id !== playerId).length;
  return moveToNextSpeaker(base, ctx, startIndex);
}

function continueAfterRemoval(
  base: ImposterState,
  state: ImposterState,
  playerId: PlayerId,
  ctx: Ctx,
): ImposterState {
  if (state.phase === "clues") return resumeClues(base, state, playerId, ctx);
  if (state.phase === "vote") return settleVote(base, ctx);
  return base;
}

function withoutId(ids: readonly PlayerId[], playerId: PlayerId): PlayerId[] {
  return ids.filter((id) => id !== playerId);
}

function stripRemovedPlayer(state: ImposterState, playerId: PlayerId): ImposterState {
  const votes = survivingVotes(state.votes, playerId);
  return {
    ...state,
    playerIds: withoutId(state.playerIds, playerId),
    clueOrder: withoutId(state.clueOrder, playerId),
    doneSpeakerIds: withoutId(state.doneSpeakerIds, playerId),
    skippedSpeakerIds: withoutId(skippedOf(state), playerId),
    votes,
    // Once the votes are public the tally is part of the ceremony: it stays as the
    // audience saw it, and a departed voter simply stops scoring (scoreWord skips them).
    tally: isCeremony(state.phase) ? state.tally : survivingTally(state, votes),
    scores: withoutKey(state.scores, playerId),
    pointsThisWord: withoutKey(state.pointsThisWord, playerId),
  };
}

export function onPlayerRemoved(
  state: ImposterState,
  playerId: PlayerId,
  ctx: Ctx,
): ImposterState {
  if (!state.playerIds.includes(playerId)) return state;
  const base = stripRemovedPlayer(state, playerId);
  const word = state.words[state.wordIndex];
  const imposterRemoved = word !== undefined && word.imposterId === playerId;
  if (imposterRemoved && state.phase !== "result" && !state.finished) {
    // Before the verdict is public there is no word left to play: no imposter, nothing to
    // catch, nobody has been told anything yet.
    if (!isCeremony(state.phase)) return cancelWord(base, ctx);
    // After it, the room has already watched the imposter be caught or get away, and the
    // crew's votes have already earned whatever they earned. Cancelling here would take
    // back points the players had been shown — so the word is resolved instead. All that is
    // actually missing is the last guess, and a guess that never arrives is a wrong one,
    // which is exactly what `resolveLastChance` means by a missing guess.
    return resolveLastChance(base, ctx);
  }
  return continueAfterRemoval(base, state, playerId, ctx);
}

/**
 * The clue turn's grace clock. A speaker whose phone drops mid-turn (people talk while giving
 * a clue, the phone idles, the OS locks it) keeps the turn for LEFT_PLAYER_GRACE_MS: the
 * deadline is pulled in, and when it fires the turn passes as a stall would. If they are back
 * before then, the turn's own backstop deadline comes back with them.
 */
function graceClueTurn(state: ImposterState, ctx: Ctx): ImposterState {
  const speaker = state.clueOrder[state.clueIndex];
  if (speaker === undefined) return state;
  return ctx.connectedIds.includes(speaker)
    ? restoreDeadline(state, ctx.now)
    : pullInDeadline(state, ctx.now);
}

/**
 * A locked phone or a backgrounded tab must not hold the room, nor lose its turn to a blink.
 * If the current speaker disconnects, their turn ends after a short grace unless they return.
 * During the vote, once only disconnected players are left to vote, the deadline is pulled in
 * to the same grace. Anyone else's connection flipping is a no-op here: findSpeaker already
 * skips disconnected players once their turn comes up.
 */
export function onPlayersChanged(state: ImposterState, ctx: Ctx): ImposterState {
  if (state.finished) return state;
  if (state.phase === "vote") return graceDeadline(state, voteWait(state), ctx);
  if (state.phase !== "clues") return state;
  return graceClueTurn(state, ctx);
}

export function isOver(state: ImposterState): boolean {
  return state.finished;
}

/** True once the votes are public: reveal, last-chance or result. */
function isCeremony(phase: ImposterPhase): boolean {
  return phase === "reveal" || phase === "last-chance" || phase === "result";
}

export function scores(state: ImposterState): Record<PlayerId, number> {
  return state.scores;
}

function clueBot(view: ImposterPlayerView): ImposterAction | null {
  if (view.phase === "clues" && view.isMyTurn) return { type: "done" };
  return null;
}

function voteBot(view: ImposterPlayerView, rng: Rng): ImposterAction | null {
  if (
    view.phase === "vote" &&
    view.myVote === null &&
    view.voteCandidates.length > 0
  ) {
    return { type: "vote", target: rng.pick(view.voteCandidates) };
  }
  return null;
}

function lastChanceBot(view: ImposterPlayerView): ImposterAction | null {
  if (view.phase !== "last-chance" || !view.isMyLastChance) return null;
  if (view.myGuess !== null || view.decoyWord === null) return null;
  return { type: "guess", text: view.decoyWord };
}

export function bot(view: ImposterPlayerView, rng: Rng): ImposterAction | null {
  return clueBot(view) ?? voteBot(view, rng) ?? lastChanceBot(view);
}

export const imposter: GameDefinition<
  ImposterState,
  ImposterAction,
  ImposterHostView,
  ImposterPlayerView,
  WordPairContent
> = {
  id: "imposter",
  name: "Imposter",
  blurb: "One of you has a decoy word. Talk it out, vote them out.",
  noTv: true,
  minPlayers: IMPOSTER_MIN_PLAYERS,
  maxPlayers: IMPOSTER_MAX_PLAYERS,
  minutes: IMPOSTER_MINUTES,
  quickMinutes: () => IMPOSTER_QUICK_MINUTES,
  contentKind: "word-pairs",
  itemsNeeded: (_playerCount, options) => wordsFor(options),
  usedContentIds,
  setup,
  actionSchema: imposterActionSchema,
  onAction,
  nextDeadline,
  nextAfterMs,
  onDeadline,
  onPlayerRemoved,
  onPlayersChanged,
  hostView: (state) => buildHostView(state),
  playerView: (state, playerId) => buildPlayerView(state, playerId),
  isOver,
  scores,
  bot,
  awards: imposterAwards,
  canReact: (state) => isReactPhase(state.phase),
};
