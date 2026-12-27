// Most Likely To's entry in the shared safety suite (@opg/sdk/safety).
import type { SuperlativeContent } from "@opg/sdk";
import type { GameSafety } from "@opg/sdk/safety";
import { mostLikelyTo } from "../index";
import { mltHostViewSchema, mltPhaseSchema, mltPlayerViewSchema, type MltAction, type MltHostView, type MltPlayerView, type MltState } from "../state";

export const mostLikelyToSafety: GameSafety<MltState, MltAction, MltHostView, MltPlayerView, SuperlativeContent> = {
  game: mostLikelyTo,
  phases: mltPhaseSchema.options,
  screens: { host: mltHostViewSchema, player: mltPlayerViewSchema },
  actions: { vote: { shownIn: ["reveal"] } },
  dealt: {
    "a prompt still to come": {
      change: (state) => ({
        ...state,
        prompts: state.prompts.map((each, at) => (at > state.roundIndex ? { id: "changed", prompt: "changed" } : each)),
      }),
    },
  },
  points: (view) => view.myPoints,
};
