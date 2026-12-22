// How tight the TV reveal has to be. Content decides this, not design: three players make two or
// three lies, eight make seven of up to 40 characters each, and both have to land inside a 1080
// stage that does not scroll. Every size here stays at or above the 28px TV floor;
// e2e/layout holds the result against the worst-case fixtures in preview.ts.

export interface RevealLook {
  /** A phone staging this itself in a no-TV room. */
  compact: boolean;
  /** Body size for every line in the reveal. */
  text: number;
  /** The real title on a phone; the TV sizes it by its length (`titleSize`). */
  truth: number;
  /** The drawing on a phone; the TV's comes from its density. */
  doodle: number;
  avatar: number;
}

/** The TV floor is 28px and the phone floor is 16px. */
export function revealLook(compact: boolean): RevealLook {
  if (compact) return { compact, text: 18, truth: 26, doodle: 220, avatar: 30 };
  return { compact, text: 28, truth: 44, doodle: 520, avatar: 40 };
}

export interface RevealDensity {
  /** The truth card's column. Narrower in a full room: long lies need the width more. */
  cardWidth: number;
  /** The drawing before the truth lands, while it is the only thing on the card. */
  drawing: number;
  /** The drawing once the real title sits beside it. */
  thumb: number;
  lieText: number;
  rowPadding: number;
  rowGap: number;
  rowHeight: number;
  headingSize: number;
  /** Room for the line that explains the artist's points. */
  explains: boolean;
}

const ROOMY: RevealDensity = {
  cardWidth: 620,
  drawing: 520,
  thumb: 170,
  lieText: 32,
  rowPadding: 10,
  rowGap: 12,
  rowHeight: 92,
  headingSize: 52,
  explains: true,
};

const TIGHT: RevealDensity = {
  cardWidth: 540,
  drawing: 460,
  thumb: 150,
  lieText: 28,
  rowPadding: 3,
  rowGap: 6,
  rowHeight: 62,
  headingSize: 36,
  explains: false,
};

/** Past this many lies the table gives up its breathing room, and the truth card its asides. */
export const ROOMY_LIES = 5;

export function revealDensity(lieCount: number): RevealDensity {
  return lieCount > ROOMY_LIES ? TIGHT : ROOMY;
}

const TITLE_MAX_SIZE = 44;
const TITLE_MIN_SIZE = 32;
/** Characters a title can have before it needs more than two or three lines at full size. */
const TITLE_FULL_SIZE_CHARS = 26;

/** The real title's size beside its thumbnail: a long one shrinks instead of running to six lines. */
export function titleSize(title: string): number {
  const over = Math.max(0, title.length - TITLE_FULL_SIZE_CHARS);
  return Math.max(TITLE_MIN_SIZE, TITLE_MAX_SIZE - over);
}

/** Past this many finders the card joins their names, which wrap where tags would stack. */
export const FINDER_TAG_LIMIT = 3;

export function showsFinderTags(count: number): boolean {
  return count <= FINDER_TAG_LIMIT;
}

/** Six is the most one lie can fool: everyone but its author and the artist. */
export function fooledAvatarSize(count: number): number {
  return count > 4 ? 32 : 40;
}
