// Doodle Bluff: pure, deterministic GameDefinition. No I/O, no Date.now, no Math.random.
// The write -> vote -> reveal spine is real-or-nah's, almost unchanged (plan/0003-doodle-bluff.md);
// what's new is the draw phase up front, the chunked stroke submit, and the artist's own score.
import { emptyDoodle, inputMs, isQuick, pullInDeadline, restoreDeadline, revealMs } from "@opg/sdk";
import type { DrawingPrompt, DrawingPromptContent, GameContext, GameDefinition, Rng } from "@opg/sdk";
import type { PlayerId, RoomOptions } from "@opg/protocol";
import { doodleBluffAwards } from "./awards";
import { botDoodle } from "./bot";
import {
  addPoints,
  anonymizeAuthor,
  candidateOrder,
  canVoteOption,
  chunkFits,
  cleanTitle,
  computeReveal,
  currentMultiplier,
  drawingIdsOf,
  fakeOptions,
  isDoneDrawing,
  nextValidDrawing,
  nonArtistIds,
  plannedRoundsOf,
  pointsFor,
  removeDrawing,
  roundRecordOf,
  titleEntriesOf,
  titleErrorOf,
  topUpWithHouseTitles,
  truthEntry,
  withoutKey,
} from "./rules";
import {
  doodleActionSchema,
  DRAWING_SLOTS,
  drawingIdOf,
  drawingsPerPlayer,
  drawMsFor,
  DOODLE_MAX_PLAYERS,
  DOODLE_MIN_PLAYERS,
  DOODLE_MINUTES,
  GALLERY_LANDED_MS,
  GALLERY_MS,
  quickMinutes,
  REVEAL_LANDED_MS,
  REVEAL_MS,
  TITLE_MS,
  TITLED_MAX,
  VOTE_MS,
  isReactPhase,
  type DoodleAction,
  type DoodleHostView,
  type DoodleOption,
  type DoodlePhase,
  type DoodlePlayerView,
  type DoodleState,
  type DrawingSlot,
} from "./state";
import { buildHostView, buildPlayerView } from "./views";

export type {
  DoodleAction,
  DoodleArtistPick,
  DoodleFooledTitle,
  DoodleGalleryEntry,
  DoodleHostOption,
  DoodleHostView,
  DoodleOption,
  DoodlePhase,
  DoodlePlayerOption,
  DoodlePlayerPrompt,
  DoodlePlayerView,
  DoodleReveal,
  DoodleRoundRecord,
  DoodleState,
  DoodleTitleError,
  DrawingSlot,
} from "./state";
export {
  doodleActionSchema,
  doodleGalleryEntrySchema,
  doodleHostOptionSchema,
  doodleHostViewSchema,
  doodlePlayerOptionSchema,
  doodlePlayerViewSchema,
  doodleRevealSchema,
  doodleTitleErrorSchema,
  drawingIdOf,
  drawingsPerPlayer,
  drawMsFor,
  DOODLE_MAX_PLAYERS,
  DOODLE_MIN_PLAYERS,
  DOODLE_MINUTES,
  DRAW_MS,
  DRAW_SINGLE_MS,
  GALLERY_MS,
  MIN_OPTIONS,
  MIN_STROKES,
  POINTS_PER_FOOL,
  POINTS_PER_FOUND,
  POINTS_TRUTH,
  REVEAL_MS,
  shownCount,
  TITLE_MAX_LENGTH,
  TITLE_MS,
  TITLED_MAX,
  VOTE_MS,
} from "./state";
export { doodleBluffAwards } from "./awards";
export { botDoodle } from "./bot";

type Ctx = GameContext<DrawingPromptContent>;

// ---------- Setup ----------

function slotFrom(item: DrawingPrompt): Pick<DrawingSlot, "promptId" | "prompt" | "houseTitles"> {
  return { promptId: item.id, prompt: item.prompt, houseTitles: [...item.houseTitles] };
}

function buildDrawings(playerIds: readonly PlayerId[], items: readonly DrawingPrompt[]) {
  const each = items.length / playerIds.length;
  const drawings: Record<string, DrawingSlot> = {};
  const drawOrder: string[] = [];
  playerIds.forEach((playerId, i) => {
    DRAWING_SLOTS.slice(0, each).forEach((slot) => {
      const item = items[i * each + slot];
      if (item === undefined) return; // unreachable: caller checked items.length
      const drawingId = drawingIdOf(playerId, slot);
      drawings[drawingId] = { artistId: playerId, doodle: emptyDoodle(), done: false, ...slotFrom(item) };
      drawOrder.push(drawingId);
    });
  });
  return { drawings, drawOrder };
}

/** One prompt per drawing dealt. Setup cannot run a game on fewer. */
function itemsNeeded(playerCount: number, options?: RoomOptions): number {
  return playerCount * drawingsPerPlayer(playerCount, isQuick(options));
}

export function setup(ctx: Ctx): DoodleState {
  const playerIds = ctx.players.map((p) => p.id);
  const needed = itemsNeeded(playerIds.length, ctx.options);
  const items = ctx.rng.shuffle(ctx.content.items).slice(0, needed);
  const empty = items.length < needed;
  const startingScores: Record<PlayerId, number> = {};
  for (const id of playerIds) startingScores[id] = 0;
  const { drawings, drawOrder } = empty ? { drawings: {}, drawOrder: [] } : buildDrawings(playerIds, items);
  return {
    phase: "draw",
    startedAt: ctx.now,
    playerIds,
    drawings,
    drawOrder,
    queueOrder: [],
    queuePos: 0,
    shownCount: 0,
    plannedRounds: 0,
    currentDrawingId: null,
    titles: {},
    titleErrors: {},
    options: null,
    votes: {},
    reveal: null,
    pointsThisRound: {},
    scores: startingScores,
    finished: empty,
    deadline: empty ? null : ctx.now + inputMs(drawMsFor(playerIds.length, isQuick(ctx.options)), ctx),
    history: [],
  };
}

// ---------- Draw phase ----------

function allConnectedDrawingsDone(state: DoodleState, ctx: Ctx): boolean {
  const connected = ctx.connectedIds.filter((id) => state.playerIds.includes(id));
  if (connected.length === 0) return false;
  return connected.every((id) => isDoneDrawing(state, id));
}

/**
 * The draw phase's grace clock: pulled in to LEFT_PLAYER_GRACE_MS while only disconnected
 * drawers are missing, and given back when a drawer who is not done is connected again.
 */
function graceDraw(state: DoodleState, ctx: Ctx): DoodleState {
  return allConnectedDrawingsDone(state, ctx) ? pullInDeadline(state, ctx.now) : restoreDeadline(state, ctx.now);
}

/**
 * Ends the draw phase once every drawer is done. When only disconnected drawers are missing
 * it pulls the deadline in to LEFT_PLAYER_GRACE_MS instead (a phone that blinks off keeps its
 * drawing, and can still finish it if it comes back in time, with the rest of the timer).
 */
function settleDraw(state: DoodleState, ctx: Ctx): DoodleState {
  if (state.phase !== "draw") return state;
  if (state.playerIds.length > 0 && state.playerIds.every((id) => isDoneDrawing(state, id))) return endDraw(state, ctx);
  return graceDraw(state, ctx);
}

function applyStrokes(
  state: DoodleState,
  playerId: PlayerId,
  action: Extract<DoodleAction, { type: "strokes" }>,
): DoodleState {
  if (state.phase !== "draw") return state;
  const drawing = state.drawings[action.drawingId];
  if (drawing === undefined || drawing.artistId !== playerId || drawing.done) return state;
  if (action.from !== drawing.doodle.s.length) return state;
  if (!chunkFits(drawing.doodle, action.strokes)) return state;
  const doodle = { v: 1 as const, s: [...drawing.doodle.s, ...action.strokes] };
  return { ...state, drawings: { ...state.drawings, [action.drawingId]: { ...drawing, doodle } } };
}

/**
 * The shrinking counterpart to `applyStrokes`, for undo and clear (issue #37). Gated by the same
 * exact-count check as an append: `from` must be the drawing's current stroke count, so a stale
 * or replayed truncate — the room already moved past the count it was built against, whether by
 * a later append or a later truncate — is silently dropped rather than reapplied. `to` must be
 * strictly less than `from`; anything else isn't a truncate and is left to "strokes" to express.
 */
function applyTruncate(
  state: DoodleState,
  playerId: PlayerId,
  action: Extract<DoodleAction, { type: "truncate" }>,
): DoodleState {
  if (state.phase !== "draw") return state;
  const drawing = state.drawings[action.drawingId];
  if (drawing === undefined || drawing.artistId !== playerId || drawing.done) return state;
  if (action.from !== drawing.doodle.s.length) return state;
  if (action.to >= action.from) return state;
  const doodle = { v: 1 as const, s: drawing.doodle.s.slice(0, action.to) };
  return { ...state, drawings: { ...state.drawings, [action.drawingId]: { ...drawing, doodle } } };
}

function applyDoodleDone(state: DoodleState, playerId: PlayerId, drawingId: string, ctx: Ctx): DoodleState {
  if (state.phase !== "draw") return state;
  const drawing = state.drawings[drawingId];
  if (drawing === undefined || drawing.artistId !== playerId || drawing.done) return state;
  const next = { ...state, drawings: { ...state.drawings, [drawingId]: { ...drawing, done: true } } };
  return settleDraw(next, ctx);
}

function endDraw(state: DoodleState, ctx: Ctx): DoodleState {
  const queueOrder = candidateOrder(state, ctx.rng.shuffle(state.playerIds));
  return startNextRound({ ...state, queueOrder, queuePos: 0, shownCount: 0 }, ctx);
}

// ---------- Round selection ----------

function startRound(state: DoodleState, found: { drawingId: string; queuePos: number }, ctx: Ctx): DoodleState {
  const advanced = { ...state, queuePos: found.queuePos, shownCount: state.shownCount + 1 };
  return {
    ...advanced,
    phase: "title",
    currentDrawingId: found.drawingId,
    plannedRounds: plannedRoundsOf(advanced),
    titles: {},
    titleErrors: {},
    options: null,
    votes: {},
    artistPickOptionId: null,
    reveal: null,
    pointsThisRound: {},
    deadline: ctx.now + inputMs(TITLE_MS, ctx),
  };
}

function startGallery(state: DoodleState, ctx: Ctx): DoodleState {
  return {
    ...state,
    phase: "gallery",
    currentDrawingId: null,
    titles: {},
    titleErrors: {},
    options: null,
    votes: {},
    artistPickOptionId: null,
    reveal: null,
    pointsThisRound: {},
    deadline: ctx.now + GALLERY_MS,
  };
}

function startNextRound(state: DoodleState, ctx: Ctx): DoodleState {
  if (state.shownCount >= TITLED_MAX) return startGallery(state, ctx);
  const found = nextValidDrawing(state);
  if (found === null) return startGallery({ ...state, queuePos: state.queueOrder.length }, ctx);
  return startRound(state, found, ctx);
}

// ---------- Title phase ----------

function mayTitle(state: DoodleState, playerId: PlayerId, drawing: DrawingSlot): boolean {
  return (
    state.phase === "title" &&
    state.playerIds.includes(playerId) &&
    drawing.artistId !== playerId &&
    state.titles[playerId] === undefined
  );
}

function applyTitle(state: DoodleState, playerId: PlayerId, text: string, ctx: Ctx): DoodleState {
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined || !mayTitle(state, playerId, drawing)) return state;
  const cleaned = cleanTitle(text);
  const error = titleErrorOf(drawing.prompt, state.titles, playerId, cleaned);
  if (error !== null) return { ...state, titleErrors: { ...state.titleErrors, [playerId]: error } };
  const titles = { ...state.titles, [playerId]: cleaned };
  const titleErrors = withoutKey(state.titleErrors, playerId);
  return settleRound({ ...state, titles, titleErrors }, ctx);
}

function buildOptions(state: DoodleState, drawing: DrawingSlot, ctx: Ctx): DoodleOption[] {
  const entries = [truthEntry(drawing), ...titleEntriesOf(state, drawing.artistId)];
  const topped = topUpWithHouseTitles(entries, ctx.rng.shuffle(drawing.houseTitles));
  const options: DoodleOption[] = [];
  for (const entry of ctx.rng.shuffle(topped)) options.push({ id: `o${options.length + 1}`, ...entry });
  return options;
}

/** No titles could arrive (nobody but the artist is connected): the round is abandoned. */
function startVote(state: DoodleState, ctx: Ctx): DoodleState {
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined) return startNextRound(state, ctx);
  const others = nonArtistIds(state, drawing.artistId).filter((id) => ctx.connectedIds.includes(id));
  // The round never reached a ballot, so it does not count toward TITLED_MAX: the plan's
  // "shown count holds" (plan/0003, edge cases) applies, and the room still gets a full set.
  if (others.length === 0) return startNextRound({ ...state, shownCount: state.shownCount - 1 }, ctx);
  return { ...state, phase: "vote", options: buildOptions(state, drawing, ctx), deadline: ctx.now + inputMs(VOTE_MS, ctx) };
}

// ---------- Vote phase ----------

function pickedOption(state: DoodleState, playerId: PlayerId, optionId: string): DoodleOption | undefined {
  const option = (state.options ?? []).find((o) => o.id === optionId);
  if (option === undefined) return undefined;
  return option.authorId === playerId ? undefined : option;
}

function mayVote(state: DoodleState, playerId: PlayerId, drawing: DrawingSlot): boolean {
  return (
    state.phase === "vote" &&
    state.playerIds.includes(playerId) &&
    drawing.artistId !== playerId &&
    state.votes[playerId] === undefined
  );
}

/** Whether a non-artist has nothing left to do: a title is in, or a vote is in (or none is possible). */
function isDone(state: DoodleState, playerId: PlayerId): boolean {
  if (state.phase === "title") return state.titles[playerId] !== undefined;
  return !canVoteOption(state.options, playerId) || state.votes[playerId] !== undefined;
}

/** The non-artists of the title or vote on stage and which of them are connected, or null when there is nobody to wait for. */
function roundPlayers(state: DoodleState, ctx: Ctx): { others: PlayerId[]; connected: PlayerId[] } | null {
  if (state.phase !== "title" && state.phase !== "vote") return null;
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined) return null;
  const others = nonArtistIds(state, drawing.artistId);
  const connected = others.filter((id) => ctx.connectedIds.includes(id));
  return connected.length === 0 ? null : { others, connected };
}

/** The title or vote's grace clock, as {@link graceDraw} is the draw phase's. */
function graceRound(state: DoodleState, connected: readonly PlayerId[], ctx: Ctx): DoodleState {
  return connected.every((id) => isDone(state, id)) ? pullInDeadline(state, ctx.now) : restoreDeadline(state, ctx.now);
}

function closeRound(state: DoodleState, ctx: Ctx): DoodleState {
  return state.phase === "title" ? startVote(state, ctx) : startReveal(state, ctx);
}

/**
 * Ends the title or vote phase once every non-artist is done. When only players who are not
 * connected are missing it does not end at once (a locked phone must keep its title or vote):
 * it pulls the deadline in to LEFT_PLAYER_GRACE_MS, so a returning player can still count. A
 * server restart does not start this clock: the worker keeps seats "connected" for 20s after one.
 */
function settleRound(state: DoodleState, ctx: Ctx): DoodleState {
  const round = roundPlayers(state, ctx);
  if (round === null) return state;
  if (round.others.every((id) => isDone(state, id))) return closeRound(state, ctx);
  return graceRound(state, round.connected, ctx);
}

function applyVote(state: DoodleState, playerId: PlayerId, optionId: string, ctx: Ctx): DoodleState {
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined || !mayVote(state, playerId, drawing)) return state;
  const option = pickedOption(state, playerId, optionId);
  if (option === undefined) return state;
  return settleRound({ ...state, votes: { ...state.votes, [playerId]: option.id } }, ctx);
}

function isOnStageArtist(state: DoodleState, playerId: PlayerId): boolean {
  return state.currentDrawingId !== null && state.drawings[state.currentDrawingId]?.artistId === playerId;
}

function mayPickFavourite(state: DoodleState, playerId: PlayerId): boolean {
  return (
    state.phase === "vote" &&
    state.playerIds.includes(playerId) &&
    isOnStageArtist(state, playerId) &&
    (state.artistPickOptionId ?? null) === null
  );
}

/**
 * The artist's favourite of the fakes. Locks in like a vote, pays nothing, and never settles the
 * round: the vote closes on the non-artists alone.
 */
function applyArtistPick(state: DoodleState, playerId: PlayerId, optionId: string): DoodleState {
  if (!mayPickFavourite(state, playerId)) return state;
  if (!fakeOptions(state.options).some((o) => o.id === optionId)) return state;
  return { ...state, artistPickOptionId: optionId };
}

function startReveal(state: DoodleState, ctx: Ctx): DoodleState {
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined || state.currentDrawingId === null) return startNextRound(state, ctx);
  const pointsMultiplier = currentMultiplier(state);
  const reveal = computeReveal({
    drawing,
    drawingId: state.currentDrawingId,
    options: state.options ?? [],
    votes: state.votes,
    playerIds: state.playerIds,
    multiplier: pointsMultiplier,
    artistPickId: state.artistPickOptionId,
  });
  const pointsThisRound = pointsFor(reveal, state.playerIds, pointsMultiplier);
  return {
    ...state,
    phase: "reveal",
    reveal,
    pointsThisRound,
    pointsMultiplier,
    scores: addPoints(state.scores, pointsThisRound),
    deadline: ctx.now + revealMs(REVEAL_MS, ctx),
  };
}

function endRound(state: DoodleState, ctx: Ctx): DoodleState {
  const record = roundRecordOf(state);
  const history = record === null ? state.history : [...state.history, record];
  return startNextRound({ ...state, history }, ctx);
}

function endGallery(state: DoodleState): DoodleState {
  return { ...state, finished: true, deadline: null };
}

// ---------- GameDefinition hooks ----------

export function onAction(state: DoodleState, playerId: PlayerId, action: DoodleAction, ctx: Ctx): DoodleState {
  if (state.finished) return state;
  if (action.type === "strokes") return applyStrokes(state, playerId, action);
  if (action.type === "truncate") return applyTruncate(state, playerId, action);
  if (action.type === "doodle-done") return applyDoodleDone(state, playerId, action.drawingId, ctx);
  if (action.type === "title") return applyTitle(state, playerId, action.text, ctx);
  if (action.type === "artist-pick") return applyArtistPick(state, playerId, action.optionId);
  return applyVote(state, playerId, action.optionId, ctx);
}

export function nextDeadline(state: DoodleState): number | null {
  return state.deadline;
}

/** When the reveal or the gallery on stage has landed; null while anyone still has something to do. */
function nextAfterMs(state: DoodleState): number | null {
  if (state.phase === "reveal") return REVEAL_LANDED_MS;
  return state.phase === "gallery" ? GALLERY_LANDED_MS : null;
}

type DeadlineHandler = (state: DoodleState, ctx: Ctx) => DoodleState;

const DEADLINE_HANDLERS = {
  draw: endDraw,
  title: startVote,
  vote: startReveal,
  reveal: endRound,
  gallery: (state: DoodleState) => endGallery(state),
} satisfies Record<DoodlePhase, DeadlineHandler>;

export function onDeadline(state: DoodleState, ctx: Ctx): DoodleState {
  if (state.finished) return state;
  return DEADLINE_HANDLERS[state.phase](state, ctx);
}

/** After a kick, ends the current phase early once whoever remains is all done. */
function advanceIfReady(state: DoodleState, ctx: Ctx): DoodleState {
  if (state.phase === "draw") return settleDraw(state, ctx);
  return settleRound(state, ctx);
}

/**
 * A connection flip can leave only absent players to act: start the grace clock. A player who
 * comes back before it runs out gets the rest of the phase's original timer back.
 */
export function onPlayersChanged(state: DoodleState, ctx: Ctx): DoodleState {
  if (state.phase === "draw") return graceDraw(state, ctx);
  const round = roundPlayers(state, ctx);
  return round === null ? state : graceRound(state, round.connected, ctx);
}

/**
 * The vote on stage without a player who left: their title stays with no author, and their vote
 * goes, or their favourite if the drawing was theirs. A favourite of *their* title stays put, or
 * the artist would learn who wrote it.
 */
function withoutBallotOf(state: DoodleState, playerId: PlayerId): DoodleState {
  if (state.phase !== "vote") return state;
  return {
    ...state,
    options: anonymizeAuthor(state.options, playerId),
    votes: withoutKey(state.votes, playerId),
    artistPickOptionId: isOnStageArtist(state, playerId) ? null : state.artistPickOptionId,
  };
}

export function onPlayerRemoved(state: DoodleState, playerId: PlayerId, ctx: Ctx): DoodleState {
  if (!state.playerIds.includes(playerId)) return state;

  let next: DoodleState = {
    ...state,
    playerIds: state.playerIds.filter((id) => id !== playerId),
    scores: withoutKey(state.scores, playerId),
    pointsThisRound: withoutKey(state.pointsThisRound, playerId),
    titles: withoutKey(state.titles, playerId),
    titleErrors: withoutKey(state.titleErrors, playerId),
  };
  for (const drawingId of drawingIdsOf(state, playerId)) next = removeDrawing(next, drawingId);
  next = withoutBallotOf(next, playerId);
  if (state.phase !== "draw") next = { ...next, plannedRounds: plannedRoundsOf(next) };
  return advanceIfReady(next, ctx);
}

export function isOver(state: DoodleState): boolean {
  return state.finished;
}

export function scores(state: DoodleState): Record<PlayerId, number> {
  return state.scores;
}

function botTitleAction(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  if (view.myTitle !== null) return null;
  return { type: "title", text: `bot title ${rng.int(1000000)} ${view.roundNumber}` };
}

function botVoteAction(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  if (view.myVote !== null || view.options === null) return null;
  const pickable = view.options.filter((o) => !o.mine);
  return pickable.length > 0 ? { type: "vote", optionId: rng.pick(pickable).id } : null;
}

function botArtistPick(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  const pick = view.artistPick ?? null;
  if (pick === null || pick.pickedId !== null) return null;
  return { type: "artist-pick", optionId: rng.pick(pick.options).id };
}

function botTitleOrVote(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  if (view.isArtist) return botArtistPick(view, rng);
  if (view.phase === "title") return botTitleAction(view, rng);
  if (view.phase === "vote") return botVoteAction(view, rng);
  return null;
}

function botDrawAction(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  for (const p of view.myPrompts) {
    if (view.myDone[p.drawingId] === true) continue;
    const count = view.myStrokeCounts[p.drawingId] ?? 0;
    if (count === 0) return { type: "strokes", drawingId: p.drawingId, from: 0, strokes: botDoodle(rng) };
    return { type: "doodle-done", drawingId: p.drawingId };
  }
  return null;
}

export function bot(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  if (view.phase === "draw") return botDrawAction(view, rng);
  return botTitleOrVote(view, rng);
}

export const doodleBluff: GameDefinition<
  DoodleState,
  DoodleAction,
  DoodleHostView,
  DoodlePlayerView,
  DrawingPromptContent
> = {
  id: "doodle-bluff",
  name: "Doodle Bluff",
  blurb: "Draw the secret prompt, write a lie for everyone else's, and hunt for the truth.",
  minPlayers: DOODLE_MIN_PLAYERS,
  maxPlayers: DOODLE_MAX_PLAYERS,
  minutes: DOODLE_MINUTES,
  quickMinutes,
  contentKind: "drawing-prompts",
  itemsNeeded,
  requiresAllItems: true,
  usedContentIds: (state) => Object.values(state.drawings).map((drawing) => drawing.promptId),
  setup,
  actionSchema: doodleActionSchema,
  onAction,
  nextDeadline,
  nextAfterMs,
  onDeadline,
  onPlayerRemoved,
  onPlayersChanged,
  hostView: (state) => buildHostView(state),
  playerView: (state, playerId, ctx) => buildPlayerView(state, playerId, ctx.sharedScreen),
  isOver,
  scores,
  bot,
  awards: doodleBluffAwards,
  canReact: (state) => isReactPhase(state.phase),
  // A drawing is data every phone already renders — the pad, the read-only view and the TV all
  // call the same paintDoodle — so nothing here needs a big screen to carry it. The reveal is a
  // weaker moment on eight separate screens than on one; that is a presentation cost, not a
  // blocker. See "## No-TV mode" in plan/0003-doodle-bluff.md.
  noTv: true,
};
