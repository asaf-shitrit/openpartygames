// Doodle Bluff's entry in the shared safety suite (@opg/sdk/safety).
import type { DrawingPromptContent, Rng } from "@opg/sdk";
import { fullestStrokes, type GameSafety } from "@opg/sdk/safety";
import { doodleBluff } from "../index";
import { anonymizeAuthor } from "../rules";
import {
  doodleHostViewSchema,
  doodlePhaseSchema,
  doodlePlayerViewSchema,
  type DoodleAction,
  type DoodleHostView,
  type DoodleOption,
  type DoodlePlayerView,
  type DoodleState,
  type DrawingSlot,
} from "../state";

function withDrawing(state: DoodleState, drawingId: string, change: Partial<DrawingSlot>): DoodleState {
  const drawing = state.drawings[drawingId];
  if (drawing === undefined) return state;
  return { ...state, drawings: { ...state.drawings, [drawingId]: { ...drawing, ...change } } };
}

/** Everything about a drawing that says what it is of, or which titles for it are the game's own. */
const OTHER_PROMPT = { promptId: "changed", prompt: "changed", houseTitles: ["changed", "changed too"] };

/** A drawing the room has not got to: the last one it will play, while there still is one ahead. */
function drawingAhead(state: DoodleState): string | undefined {
  const order = state.phase === "draw" ? state.drawOrder : state.queueOrder.slice(state.queuePos);
  return state.phase === "gallery" ? undefined : order.at(-1);
}

function artistOf(state: DoodleState, drawingId: string | null | undefined): string[] {
  const drawing = state.drawings[drawingId ?? ""];
  return drawing === undefined ? [] : [drawing.artistId];
}

/** Draws every drawing up to its caps, in chunks a phone could send, and otherwise plays as usual. */
function heaviest(view: DoodlePlayerView, rng: Rng): DoodleAction | null {
  const drawing = view.myPrompts.find(({ drawingId }) => view.myDone[drawingId] !== true);
  if (drawing === undefined) return doodleBluff.bot(view, rng);
  const { drawingId } = drawing;
  const from = view.myStrokeCounts[drawingId] ?? 0;
  const strokes = fullestStrokes(from);
  return strokes === null ? { type: "doodle-done", drawingId } : { type: "strokes", drawingId, from, strokes };
}

/** Undoes the last stroke of a drawing still on the pad. */
function rarely(view: DoodlePlayerView): DoodleAction | null {
  const drawing = view.myPrompts.find(({ drawingId }) => view.myDone[drawingId] !== true && (view.myStrokeCounts[drawingId] ?? 0) > 0);
  if (view.phase !== "draw" || drawing === undefined) return null;
  const from = view.myStrokeCounts[drawing.drawingId] ?? 0;
  return { type: "truncate", drawingId: drawing.drawingId, from, to: from - 1 };
}

/** The ballot with one player's title written by nobody, as a house title is. */
function disowned(state: DoodleState): DoodleState {
  const [author] = authorOnBallot(state);
  return author === undefined ? state : { ...state, options: anonymizeAuthor(state.options, author) };
}

function authorOnBallot(state: DoodleState): string[] {
  return (state.options ?? []).flatMap((option) => option.authorId ?? []).slice(0, 1);
}

/** The truth passed off as a fake, and a fake as the truth. */
function flipped(option: DoodleOption): DoodleOption {
  return { ...option, isTruth: !option.isTruth, isHouse: option.isHouse !== true };
}

export const doodleBluffSafety: GameSafety<DoodleState, DoodleAction, DoodleHostView, DoodlePlayerView, DrawingPromptContent> = {
  game: doodleBluff,
  phases: doodlePhaseSchema.options,
  screens: { host: doodleHostViewSchema, player: doodlePlayerViewSchema },
  actions: {
    strokes: { shownIn: ["title", "vote", "reveal", "gallery"] },
    truncate: "open",
    "doodle-done": "open",
    title: { shownIn: ["vote", "reveal"] },
    vote: { shownIn: ["reveal"] },
    "artist-pick": { shownIn: ["reveal"] },
  },
  dealt: {
    "a drawing still to come": {
      change: (state) => withDrawing(state, drawingAhead(state) ?? "", { ...OTHER_PROMPT, doodle: { v: 1, s: [{ c: 1, d: 1, g: 1, p: [1, 1] }] } }),
      knownBy: (state) => artistOf(state, drawingAhead(state)),
    },
    "the real title of the drawing on stage": {
      change: (state) => (state.phase === "reveal" ? null : withDrawing(state, state.currentDrawingId ?? "", OTHER_PROMPT)),
    },
    "which title is the real one": {
      change: (state) => (state.phase === "vote" ? { ...state, options: (state.options ?? []).map(flipped) } : null),
      knownBy: (state) => artistOf(state, state.currentDrawingId),
    },
    "who wrote a title": {
      change: (state) => (state.phase === "vote" ? disowned(state) : null),
      knownBy: authorOnBallot,
    },
  },
  points: (view) => view.myPoints,
  heaviest,
  rarely,
  // Whose drawing comes up next: a nice surprise, and no help to anyone.
  harmless: ["queueOrder.*"],
};
