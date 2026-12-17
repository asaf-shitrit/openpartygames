// How tight the TV's vote cards have to be to hold every option.
//
// A full room is eight players, every one of whom may write a lie at LIE_MAX_LENGTH, plus the
// truth: nine cards, and nothing caps the list (see `buildOptions` in ../index.ts). At the
// design's size four cards share a row, so nine would need a third, and three rows run off the
// bottom of a stage that does not scroll. Two rows fit at the design's size only while every
// card stays within three lines: a 40-character lie of wide letters, or one with no spaces that
// breaks mid-word, runs to five, and two rows of those run off the bottom too. So a ninth card,
// or a second row holding a long lie, makes the cards narrower and the type smaller, five to a
// row. e2e/layout holds this against the worst-case fixtures in preview.ts.
//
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
  padding: "18px",
  gap: 20,
};

/** Two rows of four: past this the cards go five to a row rather than start a third row. */
export const ROOMY_OPTION_LIMIT = 8;

/** One row of four: a single row has the height for any lie at the design's size. */
const ROOMY_ROW = 4;

/**
 * The longest option that stays within three lines of a design-size card whatever its letters:
 * nine of the widest (W) fill a line, and a word that wraps early can cost a line's tail.
 * Counted in UTF-16 units, so an emoji counts two, which only errs toward the tighter cards.
 */
export const ROOMY_TEXT_LIMIT = 24;

/** How tight the vote cards have to be to hold these options' texts on the stage. */
export function voteCardDensity(texts: readonly string[]): VoteCardDensity {
  if (texts.length > ROOMY_OPTION_LIMIT) return TIGHT;
  if (texts.length <= ROOMY_ROW) return ROOMY;
  const fitsRoomy = texts.every((text) => text.length <= ROOMY_TEXT_LIMIT);
  return fitsRoomy ? ROOMY : TIGHT;
}
