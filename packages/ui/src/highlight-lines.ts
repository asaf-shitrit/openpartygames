// Where the highlighter goes when the highlighted words wrap.
//
// One bar behind the whole box is right for one line. Over two it lands between them and runs
// the width of the column, so a wrapped highlight needs a bar per line, each as long as its
// own words. CSS cannot tilt a bar per wrapped line, so the lines are measured.
import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

/** One line's bar: across in the highlight's own layout px, down as a share of its height. */
export interface HighlightLine {
  left: number;
  width: number;
  top: string;
  height: string;
}

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

interface MeasuredLine {
  center: number;
  height: number;
  left: number;
  right: number;
}

/** Each run of text as painted. Only text nodes: a block child's own box spans every line. */
function textBoxes(element: HTMLElement): Box[] {
  const boxes: Box[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(node);
    boxes.push(...range.getClientRects());
  }
  return boxes.filter((box) => box.width > 0);
}

/**
 * Same line when the middles are close, not when the boxes overlap: Permanent Marker's glyph
 * boxes are taller than its line height, so neighbouring lines overlap too.
 */
function onLine(line: MeasuredLine, center: number): boolean {
  return Math.abs(line.center - center) < line.height * 0.4;
}

/** Text boxes grouped into lines; text nodes come in reading order, so the lines do too. */
function groupLines(boxes: readonly Box[]): MeasuredLine[] {
  const lines: MeasuredLine[] = [];
  for (const box of boxes) {
    const center = box.top + box.height / 2;
    const right = box.left + box.width;
    const line = lines.find((each) => onLine(each, center));
    if (line === undefined) {
      lines.push({ center, height: box.height, left: box.left, right });
    } else {
      line.left = Math.min(line.left, box.left);
      line.right = Math.max(line.right, right);
    }
  }
  return lines;
}

/** The whole box as a single line: the lower half of the letters, just clear of the bottom. */
export const ONE_LINE = { top: "44%", height: "50%" } as const;

/** A bar per line, or none when the words fit on one and the plain bar is already right. */
export function highlightLines(
  boxes: readonly Box[],
  outer: Box,
  layoutWidth: number,
  padding: number,
): HighlightLine[] {
  const lines = groupLines(boxes);
  const count = lines.length;
  if (count < 2 || layoutWidth === 0) return [];
  // The TV stage is scaled, so painted px and layout px differ.
  const scale = outer.width / layoutWidth;
  return lines.map((line, index) => ({
    left: Math.round((line.left - outer.left) / scale - padding),
    width: Math.round((line.right - line.left) / scale + padding * 2),
    top: `${((index + 0.44) / count) * 100}%`,
    height: `${50 / count}%`,
  }));
}

function sameLines(a: readonly HighlightLine[], b: readonly HighlightLine[]): boolean {
  return (
    a.length === b.length &&
    a.every((line, index) => line.left === b[index]?.left && line.width === b[index]?.width)
  );
}

/** A face arriving late changes each line's length without changing the box a wrapped text fills. */
function onFontsLoaded(measure: () => void): () => void {
  const canWatch = "fonts" in document;
  if (!canWatch) return () => undefined;
  document.fonts.addEventListener("loadingdone", measure);
  return () => document.fonts.removeEventListener("loadingdone", measure);
}

/** The bars for the words in `text`, kept current as they change, wrap or finish loading. */
export function useHighlightLines(
  outer: RefObject<HTMLElement | null>,
  text: RefObject<HTMLElement | null>,
): readonly HighlightLine[] {
  const [lines, setLines] = useState<readonly HighlightLine[]>([]);
  // On every render, because new words can wrap differently without the box changing size.
  useLayoutEffect(() => {
    const box = outer.current;
    const words = text.current;
    if (box === null || words === null) return undefined;
    const measure = () => {
      const next = highlightLines(
        textBoxes(words),
        box.getBoundingClientRect(),
        box.offsetWidth,
        words.offsetLeft,
      );
      setLines((current) => (sameLines(current, next) ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(words);
    const unwatchFonts = onFontsLoaded(measure);
    return () => {
      observer.disconnect();
      unwatchFonts();
    };
  });
  return lines;
}
