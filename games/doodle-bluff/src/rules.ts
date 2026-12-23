// Pure helpers for Doodle Bluff: none of these touch GameContext, so they are unit-testable
// without a clock or an rng. Phase transitions that need `ctx` live in index.ts and call these.
import type { PlayerId } from "@opg/protocol";
import {
  answersMatch,
  MAX_POINTS_PER_DOODLE,
  MAX_STROKES_PER_DOODLE,
  normalizeAnswer,
  roundMultiplier,
  type Doodle,
  type Stroke,
} from "@opg/sdk";
import {
  DRAWING_SLOTS,
  drawingIdOf,
  MAX_POINTS_PER_CHUNK,
  MIN_OPTIONS,
  MIN_STROKES,
  POINTS_PER_FOOL,
  POINTS_PER_FOUND,
  POINTS_TRUTH,
  TITLE_MAX_LENGTH,
  TITLED_MAX,
  type DoodleFooledTitle,
  type DoodleGalleryEntry,
  type DoodleOption,
  type DoodleReveal,
  type DoodleRoundRecord,
  type DoodleState,
  type DoodleTitleError,
  type DrawingSlot,
} from "./state";

// ---------- Text ----------

/** The shared comparison form: see normalizeAnswer in @opg/sdk. */
export const normalizeTitle = normalizeAnswer;

/** Trim + collapse inner spaces. Length is checked against the result. */
export function cleanTitle(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function isTruthTitle(promptText: string, cleaned: string): boolean {
  return answersMatch(cleaned, promptText);
}

function isDuplicateTitle(existing: Record<PlayerId, string>, playerId: PlayerId, cleaned: string): boolean {
  const normalized = normalizeTitle(cleaned);
  // Emoji-only and punctuation-only titles normalize to "" and are not
  // duplicates of one another unless the cleaned text is identical (#147).
  return Object.keys(existing).some((otherId) => {
    if (otherId === playerId) return false;
    const other = existing[otherId];
    if (other === undefined) return false;
    return normalized === "" ? other === cleaned : normalizeTitle(other) === normalized;
  });
}

/** The first reason this cleaned title is rejected, or null when it is acceptable. */
export function titleErrorOf(
  promptText: string,
  existing: Record<PlayerId, string>,
  playerId: PlayerId,
  cleaned: string,
): DoodleTitleError | null {
  if (cleaned.length === 0 || cleaned.length > TITLE_MAX_LENGTH) return "invalid";
  if (isTruthTitle(promptText, cleaned)) return "truth";
  if (isDuplicateTitle(existing, playerId, cleaned)) return "duplicate";
  return null;
}

// ---------- Draw phase ----------

/**
 * The drawings a player was dealt, in slot order. Read from the state, never from the size of the
 * room: a room that shrinks mid-game, or one saved when everybody drew two, keeps what it dealt.
 */
export function drawingIdsOf(state: Pick<DoodleState, "drawings">, playerId: PlayerId): string[] {
  return DRAWING_SLOTS.map((slot) => drawingIdOf(playerId, slot)).filter((id) => state.drawings[id] !== undefined);
}

export function isDoneDrawing(state: DoodleState, playerId: PlayerId): boolean {
  const ids = drawingIdsOf(state, playerId);
  return ids.length > 0 && doneDrawingCount(state, playerId) === ids.length;
}

export function doneDrawingIds(state: DoodleState): PlayerId[] {
  return state.playerIds.filter((id) => isDoneDrawing(state, id));
}

/** How many of a player's drawings are finished. The TV shows this for the whole draw phase. */
export function doneDrawingCount(state: DoodleState, playerId: PlayerId): number {
  return drawingIdsOf(state, playerId).filter((id) => state.drawings[id]?.done === true).length;
}

export function totalPoints(strokes: readonly Stroke[]): number {
  return strokes.reduce((sum, s) => sum + s.p.length / 2, 0);
}

/** Whether appending `chunk` to `existing` stays within every doodle cap. */
export function chunkFits(existing: Doodle, chunk: readonly Stroke[]): boolean {
  if (totalPoints(chunk) > MAX_POINTS_PER_CHUNK) return false;
  if (existing.s.length + chunk.length > MAX_STROKES_PER_DOODLE) return false;
  if (totalPoints(existing.s) + totalPoints(chunk) > MAX_POINTS_PER_DOODLE) return false;
  return true;
}

// ---------- Shown-drawing queue ----------

/** Round-robin candidate order: every player's first drawing, then every second one that was dealt. */
export function candidateOrder(state: Pick<DoodleState, "drawings">, shuffledPlayerIds: readonly PlayerId[]): string[] {
  return DRAWING_SLOTS.flatMap((slot) => shuffledPlayerIds.map((id) => drawingIdOf(id, slot))).filter(
    (id) => state.drawings[id] !== undefined,
  );
}

function isValidDrawing(drawing: DrawingSlot | undefined): drawing is DrawingSlot {
  return drawing !== undefined && drawing.doodle.s.length >= MIN_STROKES;
}

/**
 * The next showable drawing from `state.queueOrder`, starting at `state.queuePos`. Skips a slot
 * that never arrived (blank) or was dropped by a kick, so a later candidate fills in automatically
 * and the shown count holds without any separate "refill" step.
 */
export function nextValidDrawing(state: DoodleState): { drawingId: string; queuePos: number } | null {
  for (let i = state.queuePos; i < state.queueOrder.length; i += 1) {
    const id = state.queueOrder[i];
    if (id === undefined) continue;
    if (isValidDrawing(state.drawings[id])) return { drawingId: id, queuePos: i + 1 };
  }
  return null;
}

/**
 * How many rounds the room will actually play: the rounds already started plus every showable
 * drawing still ahead in the queue, capped at TITLED_MAX. Blank or dropped slots are not counted,
 * so "Drawing X of Y" never promises a drawing that will not come (#189).
 */
export function plannedRoundsOf(state: DoodleState): number {
  const ahead = state.queueOrder.slice(state.queuePos).filter((id) => isValidDrawing(state.drawings[id])).length;
  return Math.min(state.shownCount + ahead, TITLED_MAX);
}

/**
 * What the drawing on stage multiplies its awards by: 2 on the last one the room will really
 * play. `plannedRounds` is recounted after a kick, so a drawing that becomes the last one while
 * it is being titled or voted on starts paying double there and then.
 */
export function currentMultiplier(state: DoodleState): number {
  return roundMultiplier({ number: state.shownCount, count: state.plannedRounds });
}

// ---------- Removing a player ----------

export function withoutKey<T>(record: Record<string, T>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}

/** Drops a drawing that is not the one currently on stage (that one stays frozen). */
export function removeDrawing(state: DoodleState, drawingId: string): DoodleState {
  if (drawingId === state.currentDrawingId) return state;
  if (state.drawings[drawingId] === undefined) return state;
  const drawings = { ...state.drawings };
  delete drawings[drawingId];
  return { ...state, drawings, drawOrder: state.drawOrder.filter((id) => id !== drawingId) };
}

/** Their title stays pickable for everyone else but pays no author points. */
export function anonymizeAuthor(options: DoodleOption[] | null, playerId: PlayerId): DoodleOption[] | null {
  if (options === null) return null;
  return options.map((o) => (o.authorId === playerId ? { ...o, authorId: null } : o));
}

// ---------- Non-artist eligibility ----------

export function nonArtistIds(state: DoodleState, artistId: PlayerId): PlayerId[] {
  return state.playerIds.filter((id) => id !== artistId);
}

/** Whether `playerId` has at least one option on the ballot that is not their own. */
export function canVoteOption(options: readonly DoodleOption[] | null, playerId: PlayerId): boolean {
  return (options ?? []).some((o) => o.authorId !== playerId);
}

// ---------- Ballot building ----------

export interface OptionEntry {
  text: string;
  authorId: PlayerId | null;
  isTruth: boolean;
  isHouse?: boolean;
}

export function truthEntry(drawing: DrawingSlot): OptionEntry {
  return { text: drawing.prompt, authorId: null, isTruth: true };
}

export function titleEntriesOf(state: DoodleState, artistId: PlayerId): OptionEntry[] {
  return nonArtistIds(state, artistId).flatMap((id) => {
    const title = state.titles[id];
    return title === undefined ? [] : [{ text: title, authorId: id, isTruth: false }];
  });
}

/** Tops `entries` up to MIN_OPTIONS with house titles nobody has used yet. */
export function topUpWithHouseTitles(
  entries: readonly OptionEntry[],
  shuffledHouseTitles: readonly string[],
): OptionEntry[] {
  const out = [...entries];
  const seen = out.map((e) => normalizeTitle(e.text));
  for (const house of shuffledHouseTitles) {
    if (out.length >= MIN_OPTIONS) break;
    const normalized = normalizeTitle(house);
    if (seen.includes(normalized)) continue;
    seen.push(normalized);
    out.push({ text: house, authorId: null, isTruth: false, isHouse: true });
  }
  return out;
}

// ---------- Reveal and scoring ----------

export interface Ballot {
  drawingId: string;
  drawing: DrawingSlot;
  options: readonly DoodleOption[];
  votes: Record<PlayerId, string>;
  playerIds: readonly PlayerId[];
  /** Multiplies every award. Default 1. */
  multiplier?: number;
  /** The artist's favourite fake title. It pays nothing. */
  artistPickId?: string | null;
}

/** The titles the artist may pick from: everything on the ballot but the truth. */
export function fakeOptions(options: readonly DoodleOption[] | null): DoodleOption[] {
  return (options ?? []).filter((o) => !o.isTruth);
}

function fooledTitleOf(option: DoodleOption, ballot: Ballot): DoodleFooledTitle {
  const { votes, playerIds, multiplier = 1, artistPickId } = ballot;
  const fooledIds = playerIds.filter((id) => votes[id] === option.id);
  const title: DoodleFooledTitle = {
    optionId: option.id,
    text: option.text,
    authorId: option.authorId,
    fooledIds,
    points: fooledIds.length * POINTS_PER_FOOL * multiplier,
  };
  if (option.id !== artistPickId) return title;
  title.picked = true;
  if (option.authorId === null && option.isHouse !== true) title.authorLeft = true;
  return title;
}

/**
 * Every fake title worth telling the story of: an authored one, the artist's favourite whoever
 * wrote it, or a house title that fooled someone.
 */
function revealedTitlesOf(ballot: Ballot): DoodleFooledTitle[] {
  return fakeOptions(ballot.options).flatMap((option) => {
    const title = fooledTitleOf(option, ballot);
    const houseFooled = option.isHouse === true && title.fooledIds.length > 0;
    return title.authorId !== null || title.picked === true || houseFooled ? [title] : [];
  });
}

export function computeReveal(ballot: Ballot): DoodleReveal {
  const { drawing, drawingId, options, votes, playerIds, multiplier = 1 } = ballot;
  const truthId = options.find((o) => o.isTruth)?.id ?? "";
  const foundByIds = playerIds.filter((id) => votes[id] === truthId);
  return {
    artistId: drawing.artistId,
    drawingId,
    doodle: drawing.doodle,
    truthOptionId: truthId,
    prompt: drawing.prompt,
    foundByIds,
    titles: revealedTitlesOf(ballot),
    artistPoints: foundByIds.length * POINTS_PER_FOUND * multiplier,
  };
}

/** Adds `amount` to `points[id]` only when `id` already has an entry (a still-rostered player). */
function credit(points: Record<PlayerId, number>, id: PlayerId | null, amount: number): void {
  if (id === null) return;
  const current = points[id];
  if (current !== undefined) points[id] = current + amount;
}

function addTruthPoints(points: Record<PlayerId, number>, foundByIds: readonly PlayerId[], multiplier: number): void {
  for (const id of foundByIds) credit(points, id, POINTS_TRUTH * multiplier);
}

function addTitlePoints(points: Record<PlayerId, number>, titles: readonly DoodleFooledTitle[]): void {
  for (const title of titles) credit(points, title.authorId, title.points);
}

/**
 * Every vote pays exactly 500 to someone (the artist, or a fake title's author) or to nobody (a
 * house title); a voter who found the truth also earns 1000 for themselves. The artist earns
 * nothing when nobody finds it — not a penalty, just no reward. `multiplier` is the one the
 * reveal was computed with: its title and artist points already carry it.
 */
export function pointsFor(reveal: DoodleReveal, playerIds: readonly PlayerId[], multiplier = 1) {
  const points: Record<PlayerId, number> = {};
  for (const id of playerIds) points[id] = 0;
  addTruthPoints(points, reveal.foundByIds, multiplier);
  addTitlePoints(points, reveal.titles);
  credit(points, reveal.artistId, reveal.artistPoints);
  return points;
}

export function addPoints(scores: Record<PlayerId, number>, gained: Record<PlayerId, number>) {
  const next = { ...scores };
  for (const id of Object.keys(gained)) {
    if (next[id] === undefined) continue;
    next[id] = (next[id] ?? 0) + (gained[id] ?? 0);
  }
  return next;
}

// ---------- History and gallery ----------

function titleRecordOf(title: DoodleFooledTitle) {
  const record: DoodleRoundRecord["titles"][number] = { authorId: title.authorId, fooledIds: Array.from(title.fooledIds) };
  if (title.picked === true) record.picked = true;
  return record;
}

export function roundRecordOf(state: DoodleState): DoodleRoundRecord | null {
  const reveal = state.reveal;
  if (reveal === null) return null;
  return {
    drawingId: reveal.drawingId,
    artistId: reveal.artistId,
    foundByIds: [...reveal.foundByIds],
    titles: reveal.titles.map(titleRecordOf),
  };
}

function foundCountsByDrawing(history: readonly DoodleRoundRecord[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const record of history) counts.set(record.drawingId, record.foundByIds.length);
  return counts;
}

/** Every drawing still in state, gallery order, with its artist, its title, and whether it was shown. */
export function galleryEntries(state: DoodleState): DoodleGalleryEntry[] {
  const found = foundCountsByDrawing(state.history);
  return state.drawOrder.flatMap((id) => {
    const drawing = state.drawings[id];
    if (drawing === undefined) return [];
    const foundByCount = found.get(id) ?? null;
    return [
      {
        drawingId: id,
        artistId: drawing.artistId,
        doodle: drawing.doodle,
        title: drawing.prompt,
        shown: foundByCount !== null,
        foundByCount,
      },
    ];
  });
}
