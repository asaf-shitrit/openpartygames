import { z, type ZodType } from "zod";
// Real or Nah: pure, deterministic GameDefinition. No I/O, no Date.now, no Math.random.
import {
  answersMatch,
  inputMs,
  isQuick,
  normalizeAnswer,
  pullInDeadline,
  restoreDeadline,
  roundMultiplier,
} from "@opg/sdk";
import type {
  Fact,
  FactContent,
  GameContext,
  GameDefinition,
  Rng,
} from "@opg/sdk";
import type { PlayerId, RoomOptions } from "@opg/protocol";
import {
  FACTS_PER_GAME,
  LIE_MAX_LENGTH,
  MIN_OPTIONS,
  POINTS_PER_AUTO_FOOL,
  POINTS_PER_FOOL,
  POINTS_TRUTH,
  QUICK_FACTS_PER_GAME,
  RON_MAX_PLAYERS,
  RON_MIN_PLAYERS,
  RON_MINUTES,
  RON_QUICK_MINUTES,
  VOTE_MS,
  WRITE_MS,
  isReactPhase,
  type RonAction,
  type RonFactRecord,
  type RonFooledLie,
  type RonHostOption,
  type RonHostView,
  type RonLieError,
  type RonOption,
  type RonPlayerOption,
  type RonPlayerView,
  type RonReveal,
  type RonState,
  planLiesOf,
} from "./types";
import { revealDurationMs, revealLandedMs } from "./reveal-plan";
import { realOrNahAwards } from "./awards";

export type {
  RonAction,
  RonFactRecord,
  RonFooledLie,
  RonHostOption,
  RonHostView,
  RonLieError,
  RonOption,
  RonPhase,
  RonPlanLie,
  RonPlayerOption,
  RonPlayerView,
  RonReveal,
  RonState,
} from "./types";
export { realOrNahAwards } from "./awards";
export {
  FACTS_PER_GAME,
  LIE_MAX_LENGTH,
  MIN_OPTIONS,
  POINTS_PER_AUTO_FOOL,
  POINTS_PER_FOOL,
  POINTS_TRUTH,
  QUICK_FACTS_PER_GAME,
  RON_MAX_PLAYERS,
  RON_MIN_PLAYERS,
  RON_MINUTES,
  VOTE_MS,
  WRITE_MS,
  planLiesOf,
  ronHostViewSchema,
  ronPlayerViewSchema,
} from "./types";
export {
  revealDurationMs,
  revealLandedMs,
  revealPlan,
  RON_REVEAL,
  type RevealSegment,
  type RevealSegmentKind,
} from "./reveal-plan";

type Ctx = GameContext<FactContent>;

// ---------- Text ----------

/** The shared comparison form: see normalizeAnswer in @opg/sdk. */
export const normalizeLie = normalizeAnswer;

/** Trim + collapse inner spaces. Length is checked against the result. */
function cleanLie(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function isTruthText(fact: Fact, cleaned: string): boolean {
  return [fact.answer, ...fact.alternates].some((truth) => answersMatch(cleaned, truth));
}

/**
 * Whether two lies would read as the same answer on the ballot. Emoji-only and
 * punctuation-only lies normalize to ""; two of them are different lies unless the text is
 * identical (#147).
 */
function sameLie(a: string, b: string): boolean {
  if (normalizeLie(a) === "") return a === b;
  return answersMatch(a, b);
}

/** The fact's house decoys that match neither the truth, nor a taken text, nor each other. */
function unusedDecoys(fact: Fact | undefined, taken: readonly string[]): string[] {
  const unused: string[] = [];
  for (const decoy of fact?.decoys ?? []) {
    const used = [...taken, ...unused].some((text) => sameLie(text, decoy));
    if (!used && fact !== undefined && !isTruthText(fact, decoy)) unused.push(decoy);
  }
  return unused;
}

// ---------- Setup ----------

function factsFor(options: RoomOptions | undefined): number {
  return isQuick(options) ? QUICK_FACTS_PER_GAME : FACTS_PER_GAME;
}

export function setup(ctx: Ctx): RonState {
  const playerIds = ctx.players.map((p) => p.id);
  const facts = ctx.rng
    .shuffle(ctx.content.items)
    .slice(0, Math.min(factsFor(ctx.options), ctx.content.items.length));
  const startScores: Record<PlayerId, number> = {};
  for (const id of playerIds) startScores[id] = 0;
  const empty = facts.length === 0;
  return {
    phase: "write",
    factIndex: 0,
    facts: [...facts],
    playerIds,
    lies: {},
    lieErrors: {},
    options: null,
    votes: {},
    reveal: null,
    pointsThisFact: {},
    scores: startScores,
    finished: empty,
    deadline: empty ? null : ctx.now + inputMs(WRITE_MS, ctx),
  };
}

// ---------- Parsing ----------

export const ronActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("lie"), text: z.string().max(200) }),
  z.object({ type: z.literal("auto-lie") }),
  z.object({ type: z.literal("pick"), optionId: z.string().min(1).max(64) }),
]) satisfies ZodType<RonAction>;

// ---------- Options and reveal ----------

interface OptionEntry {
  text: string;
  authorId: PlayerId | null;
  isTruth: boolean;
  isDecoy?: boolean;
}

function truthEntry(fact: Fact | undefined): OptionEntry[] {
  if (fact === undefined) return [];
  return [{ text: fact.answer, authorId: null, isTruth: true }];
}

function lieEntries(state: RonState): OptionEntry[] {
  return state.playerIds.flatMap((id) => {
    const lie = state.lies[id];
    if (lie === undefined) return [];
    return [{ text: lie, authorId: id, isTruth: false }];
  });
}

/** Tops the list up to MIN_OPTIONS with house decoys nobody has used yet. */
function addDecoys(entries: OptionEntry[], fact: Fact | undefined): void {
  const missing = Math.max(0, MIN_OPTIONS - entries.length);
  const taken = entries.map((entry) => entry.text);
  for (const text of unusedDecoys(fact, taken).slice(0, missing))
    entries.push({ text, authorId: null, isTruth: false, isDecoy: true });
}

function buildOptions(state: RonState, ctx: Ctx): RonOption[] {
  const fact = state.facts[state.factIndex];
  const entries = [...truthEntry(fact), ...lieEntries(state)];
  addDecoys(entries, fact);
  const options: RonOption[] = [];
  for (const entry of ctx.rng.shuffle(entries))
    options.push({ id: `o${options.length + 1}`, ...entry });
  return options;
}

/** What the fact being played multiplies its awards by: 2 on the last one. */
function currentMultiplier(state: RonState): number {
  return roundMultiplier({ number: state.factIndex + 1, count: state.facts.length });
}

/** What each fooled player pays this lie's author: nothing to nobody, half for "Lie for me". */
function pointsPerFool(state: RonState, authorId: PlayerId | null): number {
  if (authorId === null) return 0;
  return (state.autoLieIds ?? []).includes(authorId) ? POINTS_PER_AUTO_FOOL : POINTS_PER_FOOL;
}

function fooledLie(state: RonState, option: RonOption, multiplier: number): RonFooledLie {
  const fooledIds = state.playerIds.filter((id) => state.votes[id] === option.id);
  return {
    optionId: option.id,
    text: option.text,
    authorId: option.authorId,
    fooledIds,
    points: fooledIds.length * pointsPerFool(state, option.authorId) * multiplier,
  };
}

function truthOptionId(options: readonly RonOption[]): string {
  return options.find((o) => o.isTruth)?.id ?? "";
}

function revealAnswer(fact: Fact | undefined): string {
  return fact?.answer ?? "";
}

function revealSource(fact: Fact | undefined): Fact["source"] {
  return fact?.source ?? { title: "", url: "" };
}

/**
 * Every lie worth telling the story of, with the players each one fooled. A house decoy
 * is kept once it fooled someone; a departed player's anonymized lie is not, so it is
 * never mistaken for a decoy.
 */
function revealedLies(state: RonState, multiplier: number): RonFooledLie[] {
  const lies: RonFooledLie[] = [];
  for (const option of state.options ?? []) {
    if (option.isTruth) continue;
    const lie = fooledLie(state, option, multiplier);
    const decoyFooled = option.isDecoy === true && lie.fooledIds.length > 0;
    if (lie.authorId !== null || decoyFooled) lies.push(lie);
  }
  return lies;
}

function computeReveal(state: RonState, multiplier: number): RonReveal {
  const { votes, playerIds } = state;
  const options = state.options ?? [];
  const fact = state.facts[state.factIndex];
  const truthId = truthOptionId(options);
  return {
    truthOptionId: truthId,
    answer: revealAnswer(fact),
    source: revealSource(fact),
    foundByIds: playerIds.filter((id) => votes[id] === truthId),
    lies: revealedLies(state, multiplier),
  };
}

// ---------- Phase transitions ----------

function startVote(state: RonState, ctx: Ctx): RonState {
  return {
    ...state,
    phase: "vote",
    options: buildOptions(state, ctx),
    deadline: ctx.now + inputMs(VOTE_MS, ctx),
  };
}

function addTruthPoints(
  points: Record<PlayerId, number>,
  foundByIds: readonly PlayerId[],
  multiplier: number,
): void {
  for (const id of foundByIds) points[id] = (points[id] ?? 0) + POINTS_TRUTH * multiplier;
}

function addLiePoints(
  points: Record<PlayerId, number>,
  lies: readonly RonFooledLie[],
): void {
  for (const lie of lies) {
    const authorId = lie.authorId;
    if (authorId !== null)
      points[authorId] = (points[authorId] ?? 0) + lie.points;
  }
}

function factPoints(reveal: RonReveal, playerIds: readonly PlayerId[], multiplier: number) {
  const points: Record<PlayerId, number> = {};
  for (const id of playerIds) points[id] = 0;
  addTruthPoints(points, reveal.foundByIds, multiplier);
  addLiePoints(points, reveal.lies);
  return points;
}

function addPoints(
  base: Record<PlayerId, number>,
  gained: Record<PlayerId, number>,
) {
  const totals = { ...base };
  for (const id of Object.keys(gained))
    totals[id] = (totals[id] ?? 0) + (gained[id] ?? 0);
  return totals;
}

function startReveal(state: RonState, ctx: Ctx): RonState {
  const pointsMultiplier = currentMultiplier(state);
  const computed = computeReveal(state, pointsMultiplier);
  // Freeze the plan input now: a later kick recomputes `lies`/`foundByIds`, but the
  // timeline (segment order, duration, and deadline) must not move underneath it.
  const planLies = planLiesOf(computed);
  const reveal: RonReveal = { ...computed, planLies };
  const pointsThisFact = factPoints(reveal, state.playerIds, pointsMultiplier);
  return {
    ...state,
    phase: "reveal",
    reveal,
    pointsThisFact,
    pointsMultiplier,
    scores: addPoints(state.scores, pointsThisFact),
    deadline: ctx.now + revealDurationMs({ lies: planLies }),
  };
}

/** The reveal being left, kept for end-of-game awards. Null when there is nothing to record. */
function factRecord(state: RonState): RonFactRecord | null {
  const reveal = state.reveal;
  if (reveal === null) return null;
  return {
    foundByIds: [...reveal.foundByIds],
    picks: { ...state.votes },
    lies: reveal.lies.map((lie) => ({
      optionId: lie.optionId,
      authorId: lie.authorId,
      fooledIds: [...lie.fooledIds],
    })),
  };
}

function appendFactHistory(state: RonState): RonFactRecord[] {
  const record = factRecord(state);
  const history = state.history ?? [];
  return record === null ? history : [...history, record];
}

function startNextFact(state: RonState, ctx: Ctx): RonState {
  const history = appendFactHistory(state);
  const next = state.factIndex + 1;
  if (next >= state.facts.length)
    return { ...state, finished: true, deadline: null, history };
  return {
    ...state,
    phase: "write",
    factIndex: next,
    lies: {},
    autoLieIds: [],
    lieErrors: {},
    options: null,
    votes: {},
    reveal: null,
    pointsThisFact: {},
    deadline: ctx.now + inputMs(WRITE_MS, ctx),
    history,
  };
}

function rejectLie(
  state: RonState,
  playerId: PlayerId,
  error: RonLieError,
): RonState {
  return { ...state, lieErrors: { ...state.lieErrors, [playerId]: error } };
}

function canPick(state: RonState, playerId: PlayerId): boolean {
  return (state.options ?? []).some((option) => option.authorId !== playerId);
}

/**
 * Whether this player has nothing left to do in the current phase: a lie is in, or in the
 * vote a pick is in. A player with no pickable option (all options are theirs) is done.
 */
function isDone(state: RonState, playerId: PlayerId): boolean {
  if (state.phase === "write") return state.lies[playerId] !== undefined;
  return !canPick(state, playerId) || state.votes[playerId] !== undefined;
}

function connectedPlayers(state: RonState, ctx: Ctx): PlayerId[] {
  return ctx.connectedIds.filter((id) => state.playerIds.includes(id));
}

/** Everyone connected is done, and someone who is not connected is not (yet). */
function onlyAbsentPlayersLeft(state: RonState, ctx: Ctx): boolean {
  const connected = connectedPlayers(state, ctx);
  if (connected.length === 0) return false;
  return connected.every((id) => isDone(state, id));
}

/**
 * Ends the write or vote phase once everyone is done. When only players who are not
 * connected are missing it does not end at once (a locked phone must keep its lie or pick):
 * it pulls the deadline in to LEFT_PLAYER_GRACE_MS, so a returning player can still count.
 */
function settlePhase(state: RonState, ctx: Ctx): RonState {
  if (state.phase !== "write" && state.phase !== "vote") return state;
  const everyoneDone =
    state.playerIds.length > 0 &&
    state.playerIds.every((id) => isDone(state, id));
  if (everyoneDone)
    return state.phase === "write"
      ? startVote(state, ctx)
      : startReveal(state, ctx);
  if (onlyAbsentPlayersLeft(state, ctx)) return pullInDeadline(state, ctx.now);
  return restoreDeadline(state, ctx.now);
}

// ---------- Actions ----------

function hasLied(state: RonState, playerId: PlayerId): boolean {
  return state.lies[playerId] !== undefined;
}

function mayWrite(state: RonState, playerId: PlayerId): boolean {
  return (
    state.phase === "write" &&
    state.playerIds.includes(playerId) &&
    !hasLied(state, playerId)
  );
}

function mayVote(state: RonState, playerId: PlayerId): boolean {
  return (
    state.phase === "vote" &&
    state.playerIds.includes(playerId) &&
    state.votes[playerId] === undefined
  );
}

/**
 * Same lie as someone else's. A "Lie for me" lie is compared exactly like a typed one, so a
 * rejection never says which of the two it ran into.
 */
function isDuplicateLie(
  state: RonState,
  playerId: PlayerId,
  cleaned: string,
): boolean {
  return Object.keys(state.lies).some((otherId) => {
    const other = state.lies[otherId];
    return otherId !== playerId && other !== undefined && sameLie(other, cleaned);
  });
}

/** The first reason this cleaned lie is rejected, or null when it is acceptable. */
function lieError(
  state: RonState,
  playerId: PlayerId,
  cleaned: string,
): RonLieError | null {
  if (cleaned.length === 0 || cleaned.length > LIE_MAX_LENGTH) return "invalid";
  const fact = state.facts[state.factIndex];
  if (fact !== undefined && isTruthText(fact, cleaned)) return "truth";
  if (isDuplicateLie(state, playerId, cleaned)) return "duplicate";
  return null;
}

/** Records the lie and clears any earlier rejection for this player. */
function acceptLie(
  state: RonState,
  playerId: PlayerId,
  cleaned: string,
): RonState {
  const lies = { ...state.lies, [playerId]: cleaned };
  const lieErrors = { ...state.lieErrors };
  delete lieErrors[playerId];
  return { ...state, lies, lieErrors };
}

function applyLie(
  state: RonState,
  playerId: PlayerId,
  text: string,
  ctx: Ctx,
): RonState {
  if (!mayWrite(state, playerId)) return state;
  const cleaned = cleanLie(text);
  const error = lieError(state, playerId, cleaned);
  if (error !== null) return rejectLie(state, playerId, error);
  return settlePhase(acceptLie(state, playerId, cleaned), ctx);
}

/** The decoys "Lie for me" could still hand this player; none once they have a lie. */
function autoLieChoices(state: RonState, playerId: PlayerId): string[] {
  if (!mayWrite(state, playerId)) return [];
  return unusedDecoys(state.facts[state.factIndex], Object.values(state.lies));
}

/** "Lie for me": locks in an unused decoy as this player's own lie. A stale tap does nothing. */
function applyAutoLie(state: RonState, playerId: PlayerId, ctx: Ctx): RonState {
  const choices = autoLieChoices(state, playerId);
  if (choices.length === 0) return state;
  const next = acceptLie(state, playerId, ctx.rng.pick(choices));
  return settlePhase({ ...next, autoLieIds: [...(state.autoLieIds ?? []), playerId] }, ctx);
}

/** The chosen option, when it exists and is not the player's own lie. */
function pickedOption(
  state: RonState,
  playerId: PlayerId,
  optionId: string,
): RonOption | undefined {
  const option = (state.options ?? []).find((o) => o.id === optionId);
  if (option === undefined) return undefined;
  return option.authorId === playerId ? undefined : option;
}

function applyPick(
  state: RonState,
  playerId: PlayerId,
  optionId: string,
  ctx: Ctx,
): RonState {
  if (!mayVote(state, playerId)) return state;
  const option = pickedOption(state, playerId, optionId);
  if (option === undefined) return state;
  return settlePhase(
    { ...state, votes: { ...state.votes, [playerId]: option.id } },
    ctx,
  );
}

// ---------- GameDefinition hooks ----------

export function onAction(
  state: RonState,
  playerId: PlayerId,
  action: RonAction,
  ctx: Ctx,
): RonState {
  if (state.finished) return state;
  if (action.type === "lie") return applyLie(state, playerId, action.text, ctx);
  if (action.type === "auto-lie") return applyAutoLie(state, playerId, ctx);
  return applyPick(state, playerId, action.optionId, ctx);
}

export function nextDeadline(state: RonState): number | null {
  return state.deadline;
}

/** Where the truth's finders land in the reveal on stage; null outside a reveal. */
function nextAfterMs(state: RonState): number | null {
  if (state.phase !== "reveal" || state.reveal === null) return null;
  return revealLandedMs({ lies: planLiesOf(state.reveal) });
}

export function onDeadline(state: RonState, ctx: Ctx): RonState {
  if (state.finished) return state;
  if (state.phase === "write") return startVote(state, ctx);
  if (state.phase === "vote") return startReveal(state, ctx);
  return startNextFact(state, ctx);
}

/**
 * The reveal after a kick. Everything the reveal counted when it started — each lie's
 * fooled list, its points, and `planLies` — stays as it was, so the points on stage keep
 * matching the `pointsThisFact` the standings count. Only two things follow the live
 * room: a departed author's own lie leaves the table, and the finders lose that player.
 */
function revealAfterKick(
  frozen: RonReveal | null,
  foundByIds: readonly PlayerId[],
  playerId: PlayerId,
): RonReveal | null {
  if (frozen === null) return null;
  return {
    ...frozen,
    foundByIds: [...foundByIds],
    lies: frozen.lies.filter((lie) => lie.authorId !== playerId),
    planLies: planLiesOf(frozen),
  };
}

/** Copies a per-player map without one player's entry. */
function withoutPlayer<T>(record: Record<PlayerId, T>, playerId: PlayerId) {
  const next = { ...record };
  delete next[playerId];
  return next;
}

/** Their lie stays pickable for everyone else but pays no author points. */
function anonymizeOptions(
  options: RonOption[] | null,
  playerId: PlayerId,
): RonOption[] | null {
  if (options === null) return null;
  const next: RonOption[] = [];
  for (const option of options)
    next.push(
      option.authorId === playerId ? { ...option, authorId: null } : option,
    );
  return next;
}

export function onPlayerRemoved(
  state: RonState,
  playerId: PlayerId,
  ctx: Ctx,
): RonState {
  if (!state.playerIds.includes(playerId)) return state;

  const playerIds = state.playerIds.filter((id) => id !== playerId);
  const votes = withoutPlayer(state.votes, playerId);
  const options = anonymizeOptions(state.options, playerId);
  const truthId = truthOptionId(options ?? []);
  const next: RonState = {
    ...state,
    playerIds,
    lies: withoutPlayer(state.lies, playerId),
    autoLieIds: (state.autoLieIds ?? []).filter((id) => id !== playerId),
    lieErrors: withoutPlayer(state.lieErrors, playerId),
    votes,
    options,
    pointsThisFact: withoutPlayer(state.pointsThisFact, playerId),
    scores: withoutPlayer(state.scores, playerId),
    // The reveal stays as it started, apart from a departed author's own lie (see
    // revealAfterKick): its beats, fooled lists and points are frozen like `planLies`.
    reveal: revealAfterKick(
      state.reveal,
      playerIds.filter((id) => votes[id] === truthId),
      playerId,
    ),
  };
  return settlePhase(next, ctx);
}

/** A connection flip can leave only absent players to act: start the grace clock. */
export function onPlayersChanged(state: RonState, ctx: Ctx): RonState {
  if (state.finished) return state;
  if (state.phase !== "write" && state.phase !== "vote") return state;
  return onlyAbsentPlayersLeft(state, ctx)
    ? pullInDeadline(state, ctx.now)
    : restoreDeadline(state, ctx.now);
}

export function isOver(state: RonState): boolean {
  return state.finished;
}

export function scores(state: RonState): Record<PlayerId, number> {
  return state.scores;
}

export function bot(view: RonPlayerView, rng: Rng): RonAction | null {
  if (view.phase === "write" && view.myLie === null) {
    // rng gives each bot a distinct id so their lies do not collide as duplicates.
    return {
      type: "lie",
      text: `bot lie ${rng.int(1000000)} ${view.factNumber}`,
    };
  }
  if (view.phase === "vote" && view.myPick === null && view.options !== null) {
    const pickable = view.options.filter((o) => !o.mine);
    if (pickable.length > 0)
      return { type: "pick", optionId: rng.pick(pickable).id };
  }
  return null;
}

// ---------- Views ----------

/** Options become public once writing ends. */
function optionsVisible(state: RonState): boolean {
  return state.phase !== "write";
}

/** What a reveal paid is settled when it starts; before that, what the fact is due to pay. */
function shownMultiplier(state: RonState): number {
  return state.phase === "reveal" ? (state.pointsMultiplier ?? 1) : currentMultiplier(state);
}

/** The prompt, which fact of how many and what it pays, shared by both views. */
function factMeta(state: RonState) {
  const fact = state.facts[state.factIndex];
  return {
    factNumber: Math.min(state.factIndex + 1, state.facts.length),
    factCount: state.facts.length,
    pointsMultiplier: shownMultiplier(state),
    prompt: fact?.prompt ?? "",
  };
}

function hostOptions(state: RonState): RonHostOption[] | null {
  if (!optionsVisible(state) || state.options === null) return null;
  return state.options.map((o) => ({ id: o.id, text: o.text }));
}

function playerOptions(
  state: RonState,
  playerId: PlayerId,
): RonPlayerOption[] | null {
  if (!optionsVisible(state) || state.options === null) return null;
  return state.options.map((o) => ({
    id: o.id,
    text: o.text,
    mine: o.authorId === playerId,
  }));
}

function submittedIds(state: RonState): PlayerId[] {
  return state.playerIds.filter((id) => state.lies[id] !== undefined);
}

/** Always carries `planLies`, defaulted from `lies` for a reveal saved before it existed. */
function revealInPlay(state: RonState): RonReveal | null {
  if (state.phase !== "reveal" || state.reveal === null) return null;
  return { ...state.reveal, planLies: planLiesOf(state.reveal) };
}

function revealPoints(state: RonState, playerId: PlayerId): number | null {
  if (state.phase !== "reveal") return null;
  return state.pointsThisFact[playerId] ?? 0;
}

export function buildHostView(state: RonState): RonHostView {
  return {
    phase: state.phase,
    ...factMeta(state),
    playerIds: [...state.playerIds],
    submittedIds: submittedIds(state),
    votedIds: Object.keys(state.votes),
    totals: { ...state.scores },
    options: hostOptions(state),
    reveal: revealInPlay(state),
    pointsThisFact:
      state.phase === "reveal" ? { ...state.pointsThisFact } : null,
  };
}

export function buildPlayerView(
  state: RonState,
  playerId: PlayerId,
): RonPlayerView {
  return {
    phase: state.phase,
    ...factMeta(state),
    myLie: state.lies[playerId] ?? null,
    lieError: state.lieErrors[playerId] ?? null,
    canAutoLie: autoLieChoices(state, playerId).length > 0,
    submittedCount: submittedIds(state).length,
    playerCount: state.playerIds.length,
    myPick: state.votes[playerId] ?? null,
    totals: { ...state.scores },
    options: playerOptions(state, playerId),
    reveal: revealInPlay(state),
    myPoints: revealPoints(state, playerId),
  };
}

export const realOrNah: GameDefinition<
  RonState,
  RonAction,
  RonHostView,
  RonPlayerView,
  FactContent
> = {
  id: "real-or-nah",
  name: "Real or Nah",
  blurb: "Write fake answers to real facts. Fool your friends, find the truth.",
  minPlayers: RON_MIN_PLAYERS,
  maxPlayers: RON_MAX_PLAYERS,
  minutes: RON_MINUTES,
  quickMinutes: () => RON_QUICK_MINUTES,
  contentKind: "facts",
  itemsNeeded: (_playerCount, options) => factsFor(options),
  usedContentIds: (state) => state.facts.map((fact) => fact.id),
  setup,
  actionSchema: ronActionSchema,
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
  awards: realOrNahAwards,
  canReact: (state) => isReactPhase(state.phase),
};
