// View builders. Before a drawing's reveal, no view carries its real title, and a player's own
// view never carries another player's prompt, title or vote. Each field is its own small helper
// so buildHostView/buildPlayerView stay a flat object literal with no branching of their own.
import type { PlayerId } from "@opg/protocol";
import { currentMultiplier, doneDrawingCount, doneDrawingIds, drawingIdsOf, fakeOptions, galleryEntries } from "./rules";
import {
  type DoodleArtistPick,
  type DoodleHostOption,
  type DoodleHostView,
  type DoodlePlayerOption,
  type DoodlePlayerPrompt,
  type DoodlePlayerView,
  type DoodleState,
  type DrawingSlot,
} from "./state";

function currentDrawing(state: DoodleState): DrawingSlot | null {
  if (state.currentDrawingId === null) return null;
  return state.drawings[state.currentDrawingId] ?? null;
}

function optionsVisible(state: DoodleState): boolean {
  return state.phase === "vote" || state.phase === "reveal";
}

function hostOptions(state: DoodleState): DoodleHostOption[] | null {
  if (!optionsVisible(state)) return null;
  return (state.options ?? []).map((o) => ({ id: o.id, text: o.text }));
}

/** Only the draw phase shows progress, so every other phase keeps it off the wire. */
function drawnCountsFor(state: DoodleState): Record<PlayerId, number> {
  if (state.phase !== "draw") return {};
  return Object.fromEntries(state.playerIds.map((id) => [id, doneDrawingCount(state, id)]));
}

function dealtCountsFor(state: DoodleState): Record<PlayerId, number> {
  if (state.phase !== "draw") return {};
  return Object.fromEntries(state.playerIds.map((id) => [id, drawingIdsOf(state, id).length]));
}

function writtenIdsFor(state: DoodleState): PlayerId[] {
  return state.phase === "title" ? Object.keys(state.titles) : [];
}

function votedIdsFor(state: DoodleState): PlayerId[] {
  return state.phase === "vote" ? Object.keys(state.votes) : [];
}

function revealFor(state: DoodleState) {
  return state.phase === "reveal" ? state.reveal : null;
}

function pointsThisRoundFor(state: DoodleState) {
  return state.phase === "reveal" ? { ...state.pointsThisRound } : null;
}

function galleryFor(state: DoodleState) {
  return state.phase === "gallery" ? galleryEntries(state) : null;
}

/**
 * What a reveal paid is settled when it starts, so a kick that drops the drawings after it cannot
 * relabel it. No round is on stage while everyone draws, or in the gallery.
 */
function shownMultiplier(state: DoodleState): number {
  if (state.phase === "reveal") return state.pointsMultiplier ?? 1;
  return state.phase === "title" || state.phase === "vote" ? currentMultiplier(state) : 1;
}

export function buildHostView(state: DoodleState): DoodleHostView {
  const drawing = currentDrawing(state);
  return {
    phase: state.phase,
    playerIds: [...state.playerIds],
    drawnIds: doneDrawingIds(state),
    drawnCounts: drawnCountsFor(state),
    dealtCounts: dealtCountsFor(state),
    roundNumber: state.shownCount,
    roundCount: state.plannedRounds,
    pointsMultiplier: shownMultiplier(state),
    artistId: drawing === null ? null : drawing.artistId,
    doodle: drawing === null ? null : drawing.doodle,
    writtenIds: writtenIdsFor(state),
    votedIds: votedIdsFor(state),
    options: hostOptions(state),
    reveal: revealFor(state),
    pointsThisRound: pointsThisRoundFor(state),
    totals: { ...state.scores },
    gallery: galleryFor(state),
  };
}

function myPromptsOf(state: DoodleState, playerId: PlayerId): DoodlePlayerPrompt[] {
  if (state.phase !== "draw") return [];
  return drawingIdsOf(state, playerId).flatMap((id) => {
    const drawing = state.drawings[id];
    return drawing === undefined ? [] : [{ drawingId: id, prompt: drawing.prompt }];
  });
}

function myStrokeCountsOf(state: DoodleState, playerId: PlayerId) {
  const counts: Record<string, number> = {};
  for (const id of drawingIdsOf(state, playerId)) {
    const drawing = state.drawings[id];
    if (drawing !== undefined) counts[id] = drawing.doodle.s.length;
  }
  return counts;
}

function myDoneOf(state: DoodleState, playerId: PlayerId) {
  const done: Record<string, boolean> = {};
  for (const id of drawingIdsOf(state, playerId)) {
    const drawing = state.drawings[id];
    if (drawing !== undefined) done[id] = drawing.done;
  }
  return done;
}

function playerOptions(state: DoodleState, playerId: PlayerId): DoodlePlayerOption[] | null {
  if (!optionsVisible(state)) return null;
  return (state.options ?? []).map((o) => ({ id: o.id, text: o.text, mine: o.authorId === playerId }));
}

function myTitleFor(state: DoodleState, playerId: PlayerId): string | null {
  return state.titles[playerId] ?? null;
}

function titleErrorFor(state: DoodleState, playerId: PlayerId) {
  return state.titleErrors[playerId] ?? null;
}

function myVoteFor(state: DoodleState, playerId: PlayerId): string | null {
  return state.votes[playerId] ?? null;
}

/**
 * The artist's list of fakes: no authors, and nothing to tell a house title from a player's. The
 * pick goes to nobody else, not even as "a pick was made": it would mark that title as a fake.
 * Null when there is nothing to choose from.
 */
function artistPickFor(state: DoodleState, playerId: PlayerId): DoodleArtistPick | null {
  if (state.phase !== "vote" || currentDrawing(state)?.artistId !== playerId) return null;
  const options = fakeOptions(state.options).map((o) => ({ id: o.id, text: o.text }));
  return options.length === 0 ? null : { options, pickedId: state.artistPickOptionId ?? null };
}

function myPointsFor(state: DoodleState, playerId: PlayerId): number | null {
  return state.phase === "reveal" ? (state.pointsThisRound[playerId] ?? 0) : null;
}

/** `sharedScreen` false leaves the gallery out: a no-TV phone already has it on its stage. */
export function buildPlayerView(state: DoodleState, playerId: PlayerId, sharedScreen = true): DoodlePlayerView {
  const drawing = currentDrawing(state);
  return {
    phase: state.phase,
    gameStartedAt: state.startedAt,
    playerCount: state.playerIds.length,
    myPrompts: myPromptsOf(state, playerId),
    myStrokeCounts: myStrokeCountsOf(state, playerId),
    myDone: myDoneOf(state, playerId),
    drawnCount: doneDrawingIds(state).length,
    roundNumber: state.shownCount,
    roundCount: state.plannedRounds,
    pointsMultiplier: shownMultiplier(state),
    currentDrawingId: state.currentDrawingId,
    isArtist: drawing !== null && drawing.artistId === playerId,
    doodle: drawing === null ? null : drawing.doodle,
    myTitle: myTitleFor(state, playerId),
    titleError: titleErrorFor(state, playerId),
    titledCount: Object.keys(state.titles).length,
    options: playerOptions(state, playerId),
    myVote: myVoteFor(state, playerId),
    votedCount: Object.keys(state.votes).length,
    artistPick: artistPickFor(state, playerId),
    reveal: revealFor(state),
    myPoints: myPointsFor(state, playerId),
    totals: { ...state.scores },
    gallery: sharedScreen ? galleryFor(state) : null,
  };
}
