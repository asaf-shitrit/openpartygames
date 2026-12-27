// Sketch Phone's entry in the shared safety suite (@opg/sdk/safety).
import type { DrawingPromptContent, Rng } from "@opg/sdk";
import { fullestStrokes, type GameSafety } from "@opg/sdk/safety";
import { sketchPhone } from "../index";
import { chainLinks } from "../rules";
import {
  TEXT_MAX_LENGTH,
  sketchHostViewSchema,
  sketchPhaseSchema,
  sketchPlayerViewSchema,
  type ChainLink,
  type SketchAction,
  type SketchHostView,
  type SketchPlayerView,
  type SketchState,
} from "../state";

/** The room is replaying: nobody holds a link of their own any more. */
function isReplaying(state: SketchState): boolean {
  return state.phase === "replay" || state.phase === "vote" || state.phase === "favourite";
}

/** The last link the replay has still to show, or that will be in it once the rounds are over. */
function hiddenLink(state: SketchState): ChainLink | undefined {
  const handedIn = Object.values(state.links).filter((link) => link.done);
  if (!isReplaying(state)) return handedIn.at(-1);
  const ahead = state.replayOrder.slice(state.replayPos + 1).flatMap((chain) => chainLinks(state, chain));
  const onStage = chainLinks(state, state.replayOrder[state.replayPos] ?? -1);
  const covered = state.phase === "replay" ? onStage.slice(state.revealed) : [];
  return [...covered, ...ahead].at(-1);
}

/** While the rounds run, a link's author sees it, and so does whoever was handed it next. */
function holdersOf(state: SketchState): string[] {
  const link = hiddenLink(state);
  if (link === undefined || isReplaying(state)) return [];
  const next = Object.entries(state.chainsFor[link.step + 1] ?? {}).filter(([, chain]) => chain === link.chain);
  return [link.authorId, ...next.map(([playerId]) => playerId)];
}

function changeHiddenLink(state: SketchState): SketchState | null {
  const link = hiddenLink(state);
  if (link === undefined) return null;
  const changed: ChainLink = link.kind === "words" ? { ...link, text: "changed" } : { ...link, doodle: { v: 1, s: [{ c: 1, d: 1, g: 1, p: [1, 1] }] } };
  return { ...state, links: { ...state.links, [link.id]: changed } };
}

/** Words at their longest, drawings at their caps, and otherwise plays as usual. */
function heaviest(view: SketchPlayerView, rng: Rng): SketchAction | null {
  if (view.myLinkId === null || view.myDone) return sketchPhone.bot(view, rng);
  if (view.phase !== "draw") return { type: "words", text: "漢".repeat(TEXT_MAX_LENGTH) };
  const strokes = fullestStrokes(view.myStrokeCount);
  if (strokes === null) return { type: "done", linkId: view.myLinkId };
  return { type: "strokes", linkId: view.myLinkId, from: view.myStrokeCount, strokes };
}

/** Undoes the last stroke of a drawing still on the pad. */
function rarely({ phase, myDone, myLinkId, myStrokeCount }: SketchPlayerView): SketchAction | null {
  if (phase !== "draw" || myDone || myLinkId === null || myStrokeCount === 0) return null;
  return { type: "truncate", linkId: myLinkId, from: myStrokeCount, to: myStrokeCount - 1 };
}

/** A finished link goes to one player in the next round, and to the room in the replay. */
const LINK = {
  shownIn: ["replay", "vote", "favourite"],
  handedTo: (view: SketchPlayerView, authorId: string) => view.input?.authorId === authorId,
};

export const sketchPhoneSafety: GameSafety<SketchState, SketchAction, SketchHostView, SketchPlayerView, DrawingPromptContent> = {
  game: sketchPhone,
  phases: sketchPhaseSchema.options,
  screens: { host: sketchHostViewSchema, player: sketchPlayerViewSchema },
  actions: {
    words: LINK,
    strokes: LINK,
    truncate: "open",
    done: "open",
    "next-link": "open",
    vote: { shownIn: ["favourite"] },
  },
  dealt: {
    "a link the replay has not shown": { change: changeHiddenLink, knownBy: holdersOf },
    "the phrases another player is offered": {
      change: (state) => ({
        ...state,
        suggestions: { ...state.suggestions, [state.playerIds[0] ?? ""]: ["changed"] },
        suggestionIds: ["changed"],
      }),
      knownBy: (state) => state.playerIds.slice(0, 1),
    },
  },
  points: (view) => view.myChainPoints,
  heaviest,
  rarely,
  // Whose chain is replayed next. The screens name its owner when it comes up.
  harmless: ["replayOrder.*"],
};
