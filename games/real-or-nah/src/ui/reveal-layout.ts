// The two things about the reveal's layout that content decides rather than design: how big
// the answer can be drawn, and how tight the lies table has to be to hold every lie.
//
// ---------- The answer ----------
//
// How big the revealed answer can be drawn before it stops fitting the truth card.
//
// The answer is content, not design: a pack decides whether this fact's answer is "emus" or
// "laser pointer" (the longest any real-or-nah pack ships, held there by
// scripts/content-stress.test.ts), and both have to land in the same card at the same beat.
//
// This sizes by the whole string rather than by its longest word — unlike `fitTextSize` in
// @opg/ui, which sizes headings that are allowed to wrap. The answer is not: it sits inside a
// `Highlight`, whose swipe is one bar drawn behind the whole span, so a two-line answer gets a
// single bar through the middle of both lines instead of one under each.
//
// `BODY_ADVANCE` is an estimate for Atkinson Hyperlegible bold, set deliberately wider than the
// face actually measures so the result errs small. The real guard is the layout suite: the
// worst-case reveal fixture renders this at 1920x1080 and fails if the answer crosses the card.

/** The truth card, at one table density. */
export interface TruthCardLook {
  width: number;
  paddingX: number;
  paddingTop: number;
  /** Between the card and the table. */
  columnGap: number;
  promptSize: number;
  /** REAL, beside the answer. */
  stampSize: number;
  /** "+1,000 each". */
  pointsSize: number;
}

/** The design's card. */
const WIDE_CARD: TruthCardLook = {
  width: 640,
  paddingX: 48,
  paddingTop: 48,
  columnGap: 56,
  promptSize: 34,
  stampSize: 56,
  pointsSize: 40,
};

/** What is left for the card once the table needs the width for long lies or a full room. */
const NARROW_CARD: TruthCardLook = {
  width: 480,
  paddingX: 28,
  paddingTop: 40,
  columnGap: 40,
  promptSize: 32,
  stampSize: 40,
  pointsSize: 30,
};

/** What the answer has to fit in: the card, less its padding and the highlighter swipe's own. */
export function answerWidth(card: TruthCardLook): number {
  return card.width - 2 * card.paddingX - 2 * 12;
}

/** The design's size for a short answer (design/TVRealOrNahReveal.dc.html). */
export const ANSWER_MAX = 108;
/**
 * Well clear of the 28px TV floor, however long the answer is. It is a backstop for an answer
 * longer than any pack ships, not a size the longest shipped answer should land on: if it ever
 * clamps here for real content, the card has stopped being wide enough — see the test.
 */
export const ANSWER_MIN = 40;
/** Average glyph advance as a fraction of font size, with margin, for Atkinson bold. */
export const BODY_ADVANCE = 0.7;

const SEGMENTER = new Intl.Segmenter();

/** Characters a reader sees, counting an emoji or a combining pair as one (as @opg/ui's text-fit does). */
function graphemeCount(text: string): number {
  return [...SEGMENTER.segment(text)].length;
}

/** The largest size in [ANSWER_MIN, ANSWER_MAX] at which `answer` still fits `widthPx` on one line. */
export function answerSize(answer: string, widthPx: number): number {
  const chars = graphemeCount(answer);
  if (chars === 0) return ANSWER_MAX;
  const fits = Math.floor(widthPx / (chars * BODY_ADVANCE));
  return Math.min(ANSWER_MAX, Math.max(ANSWER_MIN, fits));
}

// ---------- The lies table ----------

export interface TableDensity {
  /** The lie's own text. Never below the TV's 28px floor. */
  fontSize: number;
  /** The author's avatar, beside their name. */
  avatarSize: number;
  paddingY: number;
  rowGap: number;
  minHeight: number;
  /** The lie's line box. Two wrapped lines of a 40-character lie set every row's height. */
  lineHeight: number;
  /** "The lies", and the gap under it. */
  headingSize: number;
  headingGap: number;
  /** NAH, the author's name and what the lie paid. */
  stampSize: number;
  nameSize: number;
  pointsSize: number;
  card: TruthCardLook;
}

/** As designed: six short lies beside the wide card. */
const DESIGNED: TableDensity = {
  fontSize: 36,
  avatarSize: 52,
  paddingY: 12,
  rowGap: 12,
  minHeight: 92,
  lineHeight: 1.2,
  headingSize: 60,
  headingGap: 14,
  stampSize: 30,
  nameSize: 30,
  pointsSize: 40,
  card: WIDE_CARD,
};

const ROOMY: TableDensity = {
  fontSize: 30,
  avatarSize: 44,
  paddingY: 10,
  rowGap: 10,
  minHeight: 76,
  lineHeight: 1.2,
  headingSize: 44,
  headingGap: 12,
  stampSize: 28,
  nameSize: 28,
  pointsSize: 34,
  card: NARROW_CARD,
};

const TIGHT: TableDensity = {
  fontSize: 28,
  avatarSize: 40,
  paddingY: 4,
  rowGap: 5,
  minHeight: 60,
  lineHeight: 1.1,
  headingSize: 34,
  headingGap: 8,
  stampSize: 28,
  nameSize: 28,
  pointsSize: 34,
  card: NARROW_CARD,
};

/** Above this many rows the table has to give up its breathing room to fit the stage. */
export const ROOMY_ROW_LIMIT = 6;

/** What a row's width and height depend on. */
export interface TableRow {
  text: string;
  /** The author's name, or "House lie". */
  author: string;
}

/** The longest lie and author name the designed columns hold without a third line. */
const DESIGNED_LIE_MAX = 22;
const DESIGNED_AUTHOR_MAX = 10;
/** A lie longer than this wraps to a second line at the designed size. */
const DESIGNED_LINE_MAX = 14;
/** What the designed table's rows may add up to, and what a row and its second line each cost. */
const DESIGNED_ROWS_HEIGHT = 740;
const DESIGNED_ROW = DESIGNED.minHeight + DESIGNED.rowGap;
const DESIGNED_SECOND_LINE = 26;

function fitsDesign(rows: readonly TableRow[]): boolean {
  const wide = rows.some(
    (row) =>
      graphemeCount(row.text) > DESIGNED_LIE_MAX || graphemeCount(row.author) > DESIGNED_AUTHOR_MAX,
  );
  if (wide) return false;
  const wrapped = rows.filter((row) => graphemeCount(row.text) > DESIGNED_LINE_MAX).length;
  return rows.length * DESIGNED_ROW + wrapped * DESIGNED_SECOND_LINE <= DESIGNED_ROWS_HEIGHT;
}

/**
 * How tight the table has to be to hold these rows.
 *
 * A full room is eight players, every one of whom may write a lie at LIE_MAX_LENGTH, and
 * nothing caps the option list — so the table has to hold eight rows of 40-character text
 * inside 1080px that does not scroll. Short lies get the design's own sizes. Longer ones take
 * width from the truth card, and past six rows the rows trade padding and type for the height,
 * rather than running off the bottom. Every setting stays at or above the 28px TV floor;
 * e2e/layout holds this against the worst-case fixtures in preview.ts.
 */
export function tableDensity(rows: readonly TableRow[]): TableDensity {
  if (fitsDesign(rows)) return DESIGNED;
  return rows.length > ROOMY_ROW_LIMIT ? TIGHT : ROOMY;
}

/** The most letters the fooled column holds across one or two names beside their avatars. */
const FOOLED_NAMES_MAX = 10;
const FOOLED_NAMES_COUNT = 2;

/** Whether a lie's victims can be named, or only drawn. */
export function showsFooledNames(names: readonly string[]): boolean {
  if (names.length > FOOLED_NAMES_COUNT) return false;
  return names.reduce((total, name) => total + graphemeCount(name), 0) <= FOOLED_NAMES_MAX;
}

/**
 * The fooled avatars shrink once there are enough of them to wrap their column. Seven is the
 * most one lie can take — everyone in a full room but its author — and seven at the roomy size
 * wrap to a second line, which makes that one row half again as tall as every other.
 */
export function fooledAvatarSize(count: number): number {
  if (count > 6) return 28;
  return count > 4 ? 32 : 40;
}

/**
 * Past this many finders the truth card lists names instead of avatar tags.
 *
 * A name at NAME_MAX_LENGTH will not share a line with another inside the card, so every tag
 * costs a full row: all eight players finding the truth — which is exactly when every lie is
 * a dud and the table below is at its longest — ran the card 137px off the bottom of the
 * stage. A joined list of the same names wraps at about three names to the line.
 */
export const FINDER_TAG_LIMIT = 4;

/** Whether the truth card can afford an avatar tag per finder, or has to join their names. */
export function showsFinderTags(finderCount: number): boolean {
  return finderCount <= FINDER_TAG_LIMIT;
}

/** A pair of finders is drawn large; more of them give each tag's height back to the card. */
export function finderAvatarSize(finderCount: number): number {
  return finderCount > 2 ? 40 : 68;
}
