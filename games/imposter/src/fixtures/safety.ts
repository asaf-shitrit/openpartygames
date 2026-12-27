// Imposter's entry in the shared safety suite (@opg/sdk/safety).
import type { WordPairContent } from "@opg/sdk";
import type { GameSafety } from "@opg/sdk/safety";
import { imposter } from "../index";
import {
  MAX_GUESS_LENGTH,
  imposterHostViewSchema,
  imposterPhaseSchema,
  imposterPlayerViewSchema,
  type ImposterAction,
  type ImposterHostView,
  type ImposterPhase,
  type ImposterPlayerView,
  type ImposterState,
  type ImposterWord,
} from "../state";

/** The phases that come after the unmasking. */
const UNMASKED: ReadonlySet<ImposterPhase> = new Set(["reveal", "last-chance", "result"]);

/** The state with the word being played changed. */
function withWord(state: ImposterState, change: Partial<ImposterWord>): ImposterState {
  return { ...state, words: state.words.map((word, at) => (at === state.wordIndex ? { ...word, ...change } : word)) };
}

function imposterOf(state: ImposterState): string {
  return state.words[state.wordIndex]?.imposterId ?? "";
}

/** Somebody else at the table, to be the imposter instead. */
function otherSuspect(state: ImposterState): string {
  return state.playerIds.find((id) => id !== imposterOf(state)) ?? "";
}

export const imposterSafety: GameSafety<ImposterState, ImposterAction, ImposterHostView, ImposterPlayerView, WordPairContent> = {
  game: imposter,
  phases: imposterPhaseSchema.options,
  screens: { host: imposterHostViewSchema, player: imposterPlayerViewSchema },
  actions: {
    done: "open",
    "open-vote": "open",
    vote: { shownIn: ["reveal", "last-chance", "result"] },
    // It ends the last chance, and the result shows it at once.
    guess: "open",
    // Only the length, which the TV draws as blank tiles.
    typing: "open",
  },
  dealt: {
    "the imposter's word": {
      change: (state) => (UNMASKED.has(state.phase) ? null : withWord(state, { decoy: "changed", id: "changed" })),
      knownBy: (state) => [imposterOf(state)],
    },
    "the crew's word": {
      change: (state) => (state.phase === "result" ? null : withWord(state, { crew: "changed", id: "changed" })),
      knownBy: (state) => state.playerIds.filter((id) => id !== imposterOf(state)),
    },
    "who the imposter is": {
      change: (state) => (UNMASKED.has(state.phase) ? null : withWord(state, { imposterId: otherSuspect(state) })),
      knownBy: (state) => [imposterOf(state), otherSuspect(state)],
    },
    "a word still to come": {
      change: (state) => ({
        ...state,
        words: state.words.map((word, at) =>
          at > state.wordIndex ? { ...word, crew: "changed", decoy: "changed too", id: "changed", imposterId: otherSuspect(state) } : word,
        ),
      }),
    },
  },
  points: (view) => view.myPoints,
  // The VIP cuts the table talk short, and the imposter's phone reports how much they have typed.
  rarely: (view, rng, isVip) => {
    if (view.phase === "discuss") return isVip ? { type: "open-vote" } : null;
    return view.isMyLastChance ? { type: "typing", length: rng.int(MAX_GUESS_LENGTH) } : null;
  },
  // The table waits out all 25 seconds for an imposter whose phone is gone. The maintainer chose on
  // 2026-12-24 to keep it that way, so an imposter who dropped can come back for their last guess.
  waitsInFull: ["last-chance"],
};
