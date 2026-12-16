// Shared answer normalization: the one definition every game compares typed text with
// (Imposter's last chance, Real or Nah's lies, Doodle Bluff's titles). scripts/pack-rules.mjs
// cannot import TypeScript and keeps a copy; scripts/pack-rules.test.ts fails if they diverge.

/** Niqqud and cantillation marks: the same Hebrew word with or without them is one answer. */
const HEBREW_POINTS = /[֑-ֽֿ-ׇׂׅׄ]/g;
/** Apostrophes, backtick and the Hebrew geresh and gershayim join a word ("dont" is "don't"), not split it. */
const APOSTROPHES = /['\u2018\u2019\u02BC\u05F3\u05F4`]/g;
/** An ASCII quote between two Hebrew letters is a gershayim ("צה\"ל"), so it joins like one. */
const GERSHAYIM_QUOTE = /(?<=[\u05D0-\u05EA])"(?=[\u05D0-\u05EA])/g;

/**
 * NFC, lowercase, trim, drop Hebrew points and apostrophes, turn other punctuation into
 * spaces, drop a leading "a", "an" or "the" and collapse inner whitespace.
 * "  The Giraffe!  " -> "giraffe"; "שָׁלוֹם" -> "שלום"; "don't" -> "dont".
 */
export function normalizeAnswer(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(HEBREW_POINTS, "")
    .replace(APOSTROPHES, "")
    .replace(GERSHAYIM_QUOTE, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:an?|the)\s+/, "")
    .trim();
}

/** Hebrew's definite article, attached to the front of the word: "הכלב" is "the dog". */
const HEBREW_ARTICLE = "ה";
/** The shortest word the article may sit on: a lone letter after ה is no word. */
const MIN_BARE_LENGTH = 2;

/**
 * True when `withArticle` is `bare` with Hebrew's article in front, attached ("הכלב") or
 * after a hyphen ("ה-NBA", normalized to "ה nba"). Both sides are already normalized.
 */
function hasHebrewArticle(withArticle: string, bare: string): boolean {
  if (bare.length < MIN_BARE_LENGTH) return false;
  return withArticle === HEBREW_ARTICLE + bare || withArticle === `${HEBREW_ARTICLE} ${bare}`;
}

/**
 * The one answer comparison: equal once normalized, or equal but for Hebrew's attached
 * article on either side ("הכלב" and "כלב"), which normalizeAnswer cannot drop the way it
 * drops "the" because so many words begin with ה ("הר", "הודו").
 */
export function answersMatch(a: string, b: string): boolean {
  const left = normalizeAnswer(a);
  const right = normalizeAnswer(b);
  return left === right || hasHebrewArticle(left, right) || hasHebrewArticle(right, left);
}
