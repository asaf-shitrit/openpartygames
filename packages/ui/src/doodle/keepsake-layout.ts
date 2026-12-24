// Where everything on a saved picture goes (issue #218): a pure pass from "these blocks, top to
// bottom" to placed text, cards, drawings and arrows, given a way to measure text. The painter
// (keepsake-paint.ts) only follows it, so the layout is tested without a canvas.
import type { Doodle } from "@opg/sdk";

/** One thing on the picture. Blocks stack top to bottom, centred. */
export type KeepsakeBlock =
  /** The game's own words, big, in the marker face. */
  | { kind: "heading"; text: string }
  /** Words a player or a pack wrote, big, in the marker face. Runs in its own direction. */
  | { kind: "title"; text: string }
  /** A small line of the game's own words: whose the next thing is. */
  | { kind: "note"; text: string }
  /** A player's words on a card. Runs in its own direction. */
  | { kind: "words"; text: string }
  /** A drawing on a card, `size` picture pixels square. `taped` where nothing sits right above it. */
  | { kind: "drawing"; doodle: Doodle; size: number; taped?: boolean }
  /** The red arrow from one link of a chain to the next. */
  | { kind: "arrow" };

export type KeepsakeDirection = "ltr" | "rtl";

export interface Keepsake {
  blocks: readonly KeepsakeBlock[];
  /** Which game this is from; the site's address is added after it. */
  gameName: string;
  /** The direction of the game's own words: the reader's locale. */
  direction: KeepsakeDirection;
}

/** Font family lists, as CSS writes them. */
export interface KeepsakeFonts {
  marker: string;
  body: string;
}

export type MeasureText = (text: string, font: string) => number;

export interface PlacedText {
  kind: "text";
  lines: readonly string[];
  font: string;
  color: string;
  direction: KeepsakeDirection;
  /** Baseline of the first line. */
  y: number;
  lineHeight: number;
}

export interface PlacedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PlacedItem =
  | PlacedText
  | ({ kind: "card" } & PlacedBox)
  | ({ kind: "tape" } & PlacedBox)
  | ({ kind: "doodle"; doodle: Doodle } & PlacedBox)
  | { kind: "arrow"; y: number; size: number };

export interface KeepsakeLayout {
  width: number;
  height: number;
  items: readonly PlacedItem[];
}

export const KEEPSAKE_WIDTH = 1080;
export const KEEPSAKE_SITE = "openpartygames.org";
/** The widest a drawing or a line of words gets: the width minus a margin on each side. */
export const KEEPSAKE_BODY_WIDTH = 936;

/** The kit's colours (packages/ui/src/styles.css), as literals: a canvas cannot read a CSS variable. */
export const KEEPSAKE_COLORS = {
  ink: "#2b2b2b",
  inkSecondary: "#555555",
  paper: "#fbf8f1",
  card: "#ffffff",
  marker: "#d7372b",
  tape: "rgba(255, 228, 92, 0.8)",
  grid: "#e4ecf6",
} as const;

const MARGIN_TOP = 84;
const MARGIN_BOTTOM = 56;
const BLOCK_GAP = 30;
/** A note names the thing under it, so it sits closer to it. */
const NOTE_GAP = 14;
const FOOTER_GAP = 48;
const WORDS_PADDING = 34;
/** Between a drawing card's edge and its drawing. */
const DRAWING_PADDING = 24;
const TAPE = { width: 210, height: 50 };
const ARROW_SIZE = 84;
/** A baseline sits this far down its line, for every face the kit uses. */
const BASELINE = 0.8;

const SEGMENTER = new Intl.Segmenter();
const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}]/u;
const LETTER = /\p{L}/u;

/** The direction a piece of text runs: its first letter's, or `fallback` when it has none. */
export function directionOf(text: string, fallback: KeepsakeDirection): KeepsakeDirection {
  const first = LETTER.exec(text);
  if (first === null) return fallback;
  return RTL_LETTER.test(first[0]) ? "rtl" : "ltr";
}

/** A word cut into pieces that each fit; one piece when the whole word does. */
function breakWord(word: string, maxWidth: number, widthOf: (text: string) => number): string[] {
  if (widthOf(word) <= maxWidth) return [word];
  const pieces: string[] = [];
  let piece = "";
  for (const { segment } of SEGMENTER.segment(word)) {
    if (piece !== "" && widthOf(piece + segment) > maxWidth) {
      pieces.push(piece);
      piece = "";
    }
    piece += segment;
  }
  return [...pieces, piece];
}

/** Lines of `text` no wider than `maxWidth`, breaking a word only when it cannot fit on its own. */
export function wrapText(text: string, maxWidth: number, widthOf: (text: string) => number): string[] {
  const words = text.trim().split(/\s+/).flatMap((word) => breakWord(word, maxWidth, widthOf));
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (line !== "" && widthOf(longer) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line];
}

/** A block laid out from its own top: what it draws and how tall it is. */
interface Laid {
  items: PlacedItem[];
  height: number;
}

interface TextSpec {
  text: string;
  size: number;
  font: string;
  color: string;
  direction: KeepsakeDirection;
  maxWidth: number;
  top: number;
}

interface LaidText {
  item: PlacedText;
  height: number;
}

function layText(spec: TextSpec, measure: MeasureText): LaidText {
  const lineHeight = Math.round(spec.size * 1.25);
  const lines = wrapText(spec.text, spec.maxWidth, (text) => measure(text, spec.font));
  const { font, color, direction } = spec;
  const item: PlacedText = { kind: "text", lines, font, color, direction, y: spec.top + lineHeight * BASELINE, lineHeight };
  return { item, height: lines.length * lineHeight };
}

interface LayoutContext {
  fonts: KeepsakeFonts;
  measure: MeasureText;
  direction: KeepsakeDirection;
}

function layMarker(text: string, direction: KeepsakeDirection, ctx: LayoutContext): Laid {
  const { item, height } = layText(
    { text, size: 68, font: `400 68px ${ctx.fonts.marker}`, color: KEEPSAKE_COLORS.ink, direction, maxWidth: KEEPSAKE_BODY_WIDTH, top: 0 },
    ctx.measure,
  );
  return { items: [item], height };
}

function layNote(text: string, ctx: LayoutContext): Laid {
  const { item, height } = layText(
    { text, size: 38, font: `700 38px ${ctx.fonts.body}`, color: KEEPSAKE_COLORS.inkSecondary, direction: ctx.direction, maxWidth: KEEPSAKE_BODY_WIDTH, top: 0 },
    ctx.measure,
  );
  return { items: [item], height };
}

/** `size` wide and centred. */
function centred(size: number): number {
  return (KEEPSAKE_WIDTH - size) / 2;
}

function layWords(text: string, ctx: LayoutContext): Laid {
  const words = layText(
    {
      text,
      size: 52,
      font: `700 52px ${ctx.fonts.body}`,
      color: KEEPSAKE_COLORS.ink,
      direction: directionOf(text, ctx.direction),
      maxWidth: KEEPSAKE_BODY_WIDTH - 2 * WORDS_PADDING,
      top: WORDS_PADDING,
    },
    ctx.measure,
  );
  const height = words.height + 2 * WORDS_PADDING;
  return { items: [{ kind: "card", x: centred(KEEPSAKE_BODY_WIDTH), y: 0, width: KEEPSAKE_BODY_WIDTH, height }, words.item], height };
}

function layDrawing({ doodle, size, taped = false }: { doodle: Doodle; size: number; taped?: boolean }): Laid {
  const x = centred(size);
  const inner = size - 2 * DRAWING_PADDING;
  const items: PlacedItem[] = [
    { kind: "card", x, y: 0, width: size, height: size },
    { kind: "doodle", doodle, x: x + DRAWING_PADDING, y: DRAWING_PADDING, width: inner, height: inner },
  ];
  // Mostly above the edge, so it covers none of the drawing.
  if (taped) items.push({ kind: "tape", x: centred(TAPE.width), y: -0.7 * TAPE.height, ...TAPE });
  return { items, height: size };
}

function layBlock(block: KeepsakeBlock, ctx: LayoutContext): Laid {
  switch (block.kind) {
    case "heading":
      return layMarker(block.text, ctx.direction, ctx);
    case "title":
      return layMarker(block.text, directionOf(block.text, ctx.direction), ctx);
    case "note":
      return layNote(block.text, ctx);
    case "words":
      return layWords(block.text, ctx);
    case "drawing":
      return layDrawing(block);
    case "arrow":
      break;
  }
  return { items: [{ kind: "arrow", y: 0, size: ARROW_SIZE }], height: ARROW_SIZE };
}

function layFooter(gameName: string, ctx: LayoutContext): Laid {
  const { item, height } = layText(
    {
      text: `${gameName} · ${KEEPSAKE_SITE}`,
      size: 32,
      font: `400 32px ${ctx.fonts.body}`,
      color: KEEPSAKE_COLORS.inkSecondary,
      direction: ctx.direction,
      maxWidth: KEEPSAKE_BODY_WIDTH,
      top: 0,
    },
    ctx.measure,
  );
  return { items: [item], height };
}

function movedDown(items: readonly PlacedItem[], by: number): PlacedItem[] {
  return items.map((item) => ({ ...item, y: item.y + by }));
}

/** Places every block, then the footer, and says how tall the picture came out. */
export function layoutKeepsake(keepsake: Keepsake, fonts: KeepsakeFonts, measure: MeasureText): KeepsakeLayout {
  const ctx: LayoutContext = { fonts, measure, direction: keepsake.direction };
  const items: PlacedItem[] = [];
  let y = MARGIN_TOP;
  let gap = 0;
  for (const block of keepsake.blocks) {
    const laid = layBlock(block, ctx);
    y += gap;
    items.push(...movedDown(laid.items, y));
    y += laid.height;
    gap = block.kind === "note" ? NOTE_GAP : BLOCK_GAP;
  }
  const footer = layFooter(keepsake.gameName, ctx);
  y += FOOTER_GAP;
  items.push(...movedDown(footer.items, y));
  return { width: KEEPSAKE_WIDTH, height: Math.ceil(y + footer.height + MARGIN_BOTTOM), items };
}
