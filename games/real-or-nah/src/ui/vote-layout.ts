// How tight the TV's vote cards have to be to hold every option.
//
// A full room is eight players, every one of whom may write a lie at LIE_MAX_LENGTH, plus the
// truth: nine cards, and nothing caps the list (see `buildOptions` in ../index.ts). At the
// design's size four cards share a row, so nine would need a third. A lie with no spaces in it
// breaks mid-word and runs four lines or more, and three rows of those run off the bottom of
// a stage that does not scroll. Two rows fit at the design's size, so only a ninth card makes
// the cards narrower and the type smaller, five to a row, to stay on two rows. e2e/layout
// holds this against the worst-case fixtures in preview.ts.

export interface VoteCardDensity {
  width: number;
  /** The option's text. Never below the TV's 28px floor. */
  fontSize: number;
  minHeight: number;
  padding: string;
  /** Between cards, both across a row and between rows. */
  gap: number;
}

/** design/TVRealOrNahVote.dc.html: four to a row. */
const ROOMY: VoteCardDensity = {
  width: 420,
  fontSize: 44,
  minHeight: 176,
  padding: "26px 24px",
  gap: 28,
};

/** Five to a row: 5 × 336 + 4 × 20 = 1760px, inside the stage's 1776px between its margins. */
const TIGHT: VoteCardDensity = {
  width: 336,
  fontSize: 32,
  minHeight: 140,
  padding: "18px 18px",
  gap: 20,
};

/** Two rows of four: past this the cards go five to a row rather than start a third row. */
export const ROOMY_OPTION_LIMIT = 8;

/** How tight the vote cards have to be to hold `optionCount` of them on the stage. */
export function voteCardDensity(optionCount: number): VoteCardDensity {
  return optionCount > ROOMY_OPTION_LIMIT ? TIGHT : ROOMY;
}
