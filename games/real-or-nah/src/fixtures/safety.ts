// Real or Nah's entry in the shared safety suite (@opg/sdk/safety).
import type { Fact, FactContent } from "@opg/sdk";
import type { GameSafety } from "@opg/sdk/safety";
import { realOrNah } from "../index";
import { ronHostViewSchema, ronPhaseSchema, ronPlayerViewSchema, type RonAction, type RonHostView, type RonOption, type RonPlayerView, type RonState } from "../types";

/** A fact with everything but its prompt changed: each of these gives the answer away, or a decoy for one. */
function withoutTruth(fact: Fact): Fact {
  return {
    ...fact,
    id: "changed",
    answer: "changed",
    alternates: fact.alternates.map((_, at) => `changed alternate ${at}`),
    decoys: fact.decoys.map((_, at) => `changed decoy ${at}`),
    source: { title: "changed", url: "https://example.org/changed" },
  };
}

/** Where on the ballot the first lie by a player is, or -1. */
function firstLie(options: readonly RonOption[]): number {
  return options.findIndex((option) => option.authorId !== null);
}

/** The ballot with that lie written by nobody, as a house decoy is. */
function disowned(options: readonly RonOption[]): RonOption[] {
  return options.map((option, at) => (at === firstLie(options) ? { ...option, authorId: null, isDecoy: true } : option));
}

function authorOfFirstLie(state: RonState): string[] {
  const options = state.options ?? [];
  return options.slice(firstLie(options)).flatMap((option) => option.authorId ?? []).slice(0, 1);
}

/** The truth passed off as a fake, and a fake as the truth. */
function flipped(option: RonOption): RonOption {
  return { ...option, isTruth: !option.isTruth };
}

export const realOrNahSafety: GameSafety<RonState, RonAction, RonHostView, RonPlayerView, FactContent> = {
  game: realOrNah,
  phases: ronPhaseSchema.options,
  screens: { host: ronHostViewSchema, player: ronPlayerViewSchema },
  actions: {
    lie: { shownIn: ["vote", "reveal"] },
    // Its text is the game's own decoy, and `whose lie the game wrote` below covers the rest.
    "auto-lie": "open",
    pick: { shownIn: ["reveal"] },
  },
  dealt: {
    "the answer to the fact on stage": {
      change: (state) =>
        state.phase === "reveal"
          ? null
          : { ...state, facts: state.facts.map((fact, at) => (at === state.factIndex ? withoutTruth(fact) : fact)) },
    },
    "a fact still to come": {
      change: (state) => ({
        ...state,
        facts: state.facts.map((fact, at) => (at > state.factIndex ? { ...withoutTruth(fact), prompt: "changed ____" } : fact)),
      }),
    },
    "which option is the truth": {
      change: (state) => (state.phase === "vote" ? { ...state, options: (state.options ?? []).map(flipped) } : null),
    },
    "who wrote a lie": {
      change: (state) => (state.phase === "vote" ? { ...state, options: disowned(state.options ?? []) } : null),
      knownBy: authorOfFirstLie,
    },
    "whose lie the game wrote": {
      change: (state) => (state.phase === "reveal" ? null : { ...state, autoLieIds: [...state.playerIds] }),
    },
  },
  points: (view) => view.myPoints,
  rarely: (view) => (view.canAutoLie === true ? { type: "auto-lie" } : null),
};
