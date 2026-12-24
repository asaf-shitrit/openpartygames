import { z } from "zod";
// Tiny GameDefinition used by the SDK test harness. Three rounds; every player taps
// once per round for +100. A round ends as soon as every *connected* player has tapped,
// or after a 10s deadline. It exists only to exercise RoomCore and runBotPlaythrough.

import type { PlayerId } from "@opg/protocol";
import { pullInDeadline, restoreDeadline, type GraceRestore } from "../grace";
import type { GameContext, GameDefinition, WordPairContent } from "../types";

export const TAP_ROUNDS = 3;
export const TAP_ROUND_MS = 10_000;
export const TAP_POINTS = 100;

export type TapAction = { type: "tap" };

export interface TapState {
  round: number;
  tapped: PlayerId[];
  scores: Record<PlayerId, number>;
  over: boolean;
  deadline: number | null;
  graceRestore?: GraceRestore | undefined;
  /** The crew words `tapGameDealing` dealt, which no view ever shows. */
  dealt?: string[];
}

export interface TapHostView {
  round: number;
  roundCount: number;
  over: boolean;
  tappedIds: PlayerId[];
  scores: Record<PlayerId, number>;
}

export interface TapPlayerView {
  round: number;
  roundCount: number;
  over: boolean;
  tapped: boolean;
  myScore: number;
}

function advance(state: TapState, now: number): TapState {
  const round = state.round + 1;
  if (round > TAP_ROUNDS) {
    return { ...state, over: true, deadline: null, tapped: [] };
  }
  return { ...state, round, tapped: [], deadline: now + TAP_ROUND_MS };
}

export const tapGame: GameDefinition<
  TapState,
  TapAction,
  TapHostView,
  TapPlayerView,
  WordPairContent
> = {
  id: "tap",
  name: "Tap Test",
  blurb: "A fixture game for SDK tests.",
  minPlayers: 3,
  maxPlayers: 8,
  minutes: 1,
  contentKind: "word-pairs",

  setup(ctx) {
    const scores: Record<PlayerId, number> = {};
    for (const p of ctx.players) scores[p.id] = 0;
    return {
      round: 1,
      tapped: [],
      scores,
      over: false,
      deadline: ctx.now + TAP_ROUND_MS,
    };
  },

  actionSchema: z.object({ type: z.literal("tap") }),

  onAction(state, playerId, action, ctx) {
    if (action.type !== "tap" || state.over) return state;
    if (state.tapped.includes(playerId)) return state;
    const next: TapState = {
      ...state,
      tapped: [...state.tapped, playerId],
      scores: {
        ...state.scores,
        [playerId]: (state.scores[playerId] ?? 0) + TAP_POINTS,
      },
    };
    const allConnectedTapped =
      ctx.connectedIds.length > 0 &&
      ctx.connectedIds.every((id) => next.tapped.includes(id));
    return allConnectedTapped ? advance(next, ctx.now) : next;
  },

  nextDeadline(state) {
    return state.deadline;
  },

  onDeadline(state, ctx) {
    return state.over ? state : advance(state, ctx.now);
  },

  onPlayerRemoved(state, playerId, ctx) {
    if (!state.tapped.includes(playerId)) return state;
    // Dropping a tapper rebuilds the round for the rest, so its timer restarts.
    return {
      ...state,
      tapped: state.tapped.filter((id) => id !== playerId),
      deadline: ctx.now + TAP_ROUND_MS,
    };
  },

  hostView(state) {
    return {
      round: state.round,
      roundCount: TAP_ROUNDS,
      over: state.over,
      tappedIds: [...state.tapped],
      scores: { ...state.scores },
    };
  },

  playerView(state, playerId) {
    return {
      round: state.round,
      roundCount: TAP_ROUNDS,
      over: state.over,
      tapped: state.tapped.includes(playerId),
      myScore: state.scores[playerId] ?? 0,
    };
  },

  isOver(state) {
    return state.over;
  },

  scores(state) {
    return { ...state.scores };
  },

  bot(view) {
    return view.over || view.tapped ? null : { type: "tap" };
  },
};

/** Same fixture, opted into no-TV mode, for tests that need a startable game there. */
export const tapGameNoTv: GameDefinition<
  TapState,
  TapAction,
  TapHostView,
  TapPlayerView,
  WordPairContent
> = { ...tapGame, id: "tap-no-tv", noTv: true };

/**
 * Same fixture, but implements onPlayersChanged: a disconnected tapper is un-tapped, same
 * as a kick, so RoomCore's connection-flip wiring has something to exercise. Untapping a
 * player who never tapped (or who is still connected) is a no-op, same state object back.
 */
export const tapGamePlayersChanged: GameDefinition<
  TapState,
  TapAction,
  TapHostView,
  TapPlayerView,
  WordPairContent
> = {
  ...tapGame,
  id: "tap-players-changed",
  onPlayersChanged(state, ctx) {
    const stillTapped = state.tapped.filter((id) =>
      ctx.connectedIds.includes(id),
    );
    if (stillTapped.length === state.tapped.length) return state;
    return { ...state, tapped: stillTapped };
  },
};

/**
 * The grace clock the real games run: the round's timer is pulled in while only disconnected
 * players have not tapped, and given back when one of them returns.
 */
export function graceTapRound<S extends TapState>(state: S, ctx: GameContext): S {
  return ctx.connectedIds.every((id) => state.tapped.includes(id))
    ? pullInDeadline(state, ctx.now)
    : restoreDeadline(state, ctx.now);
}

/** Same fixture, with that grace clock. */
export const tapGameGrace: GameDefinition<
  TapState,
  TapAction,
  TapHostView,
  TapPlayerView,
  WordPairContent
> = {
  ...tapGame,
  id: "tap-grace",
  onPlayersChanged: graceTapRound,
};

/** How many word pairs `tapGameDealing` deals. */
export const TAP_DEAL = 2;

/** Same fixture, but it deals content and reports it, so RoomCore's no-repeat rule has something to track. */
export const tapGameDealing: GameDefinition<
  TapState,
  TapAction,
  TapHostView,
  TapPlayerView,
  WordPairContent
> = {
  ...tapGame,
  id: "tap-dealing",
  itemsNeeded: () => TAP_DEAL,
  usedContentIds: (state) => state.dealt ?? [],
  setup(ctx) {
    const dealt = ctx.rng.shuffle(ctx.content.items).slice(0, TAP_DEAL);
    return { ...tapGame.setup(ctx), dealt: dealt.map((pair) => pair.crew) };
  },
};

/** The round of `tapGameReacting` that is open to reactions. */
export const TAP_REACT_ROUND = 2;

/** Same fixture, open to reactions in its second round only, so RoomCore's gate has both sides. */
export const tapGameReacting: GameDefinition<
  TapState,
  TapAction,
  TapHostView,
  TapPlayerView,
  WordPairContent
> = {
  ...tapGame,
  noTv: true,
  canReact: (state) => state.round === TAP_REACT_ROUND,
};
