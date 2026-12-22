// View builders. During the vote phase nobody's view may say who voted for whom.
import type { PlayerId } from "@opg/protocol";
import { currentMultiplier } from "./rules";
import type { MltHostView, MltPlayerView, MltState } from "./state";

function roundNumber(state: MltState): number {
  return Math.min(state.roundIndex, state.prompts.length - 1) + 1;
}

function promptOf(state: MltState): string {
  return state.prompts[state.roundIndex]?.prompt ?? "";
}

/** What a reveal paid is settled when it starts; a vote pays what its round is due to. */
function shownMultiplier(state: MltState): number {
  return state.phase === "reveal" ? (state.pointsMultiplier ?? 1) : currentMultiplier(state);
}

export function buildHostView(state: MltState): MltHostView {
  return {
    phase: state.phase,
    roundNumber: roundNumber(state),
    roundCount: state.prompts.length,
    pointsMultiplier: shownMultiplier(state),
    prompt: promptOf(state),
    playerIds: [...state.playerIds],
    votedIds:
      state.phase === "vote"
        ? state.playerIds.filter((id) => state.votes[id] !== undefined)
        : [],
    totals: { ...state.scores },
    reveal: state.reveal,
    pointsThisRound: state.phase === "reveal" ? { ...state.pointsThisRound } : null,
  };
}

export function buildPlayerView(
  state: MltState,
  playerId: PlayerId,
): MltPlayerView {
  return {
    phase: state.phase,
    roundNumber: roundNumber(state),
    roundCount: state.prompts.length,
    pointsMultiplier: shownMultiplier(state),
    prompt: promptOf(state),
    voteCandidates: [...state.playerIds],
    myVote: state.votes[playerId] ?? null,
    votedCount: Object.keys(state.votes).length,
    playerCount: state.playerIds.length,
    totals: { ...state.scores },
    reveal: state.reveal,
    myPoints:
      state.phase === "reveal" ? (state.pointsThisRound[playerId] ?? 0) : null,
  };
}
