// Paints a laid-out keepsake (keepsake-layout.ts): notebook paper, taped cards, drawings in the
// same strokes every screen uses. Like paint.ts it takes a narrow structural context, which a
// real CanvasRenderingContext2D satisfies, so it is tested with a plain recording object.
import { DOODLE_INKS } from "./inks";
import { KEEPSAKE_COLORS } from "./keepsake-layout";
import type { KeepsakeLayout, PlacedBox, PlacedItem, PlacedText } from "./keepsake-layout";
import { paintStrokes } from "./paint";
import type { DoodleCanvasContext } from "./paint";
import type { Doodle } from "@opg/sdk";

export interface KeepsakeCanvasContext extends DoodleCanvasContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  direction: CanvasDirection;
  fillRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
  fill(): void;
  translate(x: number, y: number): void;
}

const GRID_STEP = 48;
const GRID_LINE = 2;
const BORDER = 8;
/** The kit's uneven card corners (--opg-radius-m) at picture scale: [across, down] per corner. */
const CORNERS = {
  topLeft: [66, 26],
  topRight: [22, 57],
  bottomRight: [57, 22],
  bottomLeft: [26, 66],
} as const;
/** How far the tape's ends lean, so it reads as stuck on by hand. */
const TAPE_LEAN = 9;
/** Strokes are the pad's 4px on about a 320px drawing. */
const STROKE_RATIO = 4 / 320;

function paintPaper(ctx: KeepsakeCanvasContext, width: number, height: number): void {
  ctx.fillStyle = KEEPSAKE_COLORS.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = KEEPSAKE_COLORS.grid;
  for (let x = 0; x < width; x += GRID_STEP) ctx.fillRect(x, 0, GRID_LINE, height);
  for (let y = 0; y < height; y += GRID_STEP) ctx.fillRect(0, y, width, GRID_LINE);
}

function paintCard(ctx: KeepsakeCanvasContext, { x, y, width, height }: PlacedBox): void {
  const right = x + width;
  const bottom = y + height;
  const { topLeft, topRight, bottomRight, bottomLeft } = CORNERS;
  ctx.beginPath();
  ctx.moveTo(x + topLeft[0], y);
  ctx.lineTo(right - topRight[0], y);
  ctx.quadraticCurveTo(right, y, right, y + topRight[1]);
  ctx.lineTo(right, bottom - bottomRight[1]);
  ctx.quadraticCurveTo(right, bottom, right - bottomRight[0], bottom);
  ctx.lineTo(x + bottomLeft[0], bottom);
  ctx.quadraticCurveTo(x, bottom, x, bottom - bottomLeft[1]);
  ctx.lineTo(x, y + topLeft[1]);
  ctx.quadraticCurveTo(x, y, x + topLeft[0], y);
  ctx.closePath();
  ctx.fillStyle = KEEPSAKE_COLORS.card;
  ctx.fill();
  ctx.strokeStyle = KEEPSAKE_COLORS.ink;
  ctx.lineWidth = BORDER;
  ctx.stroke();
}

function paintTape(ctx: KeepsakeCanvasContext, { x, y, width, height }: PlacedBox): void {
  ctx.beginPath();
  ctx.moveTo(x, y + TAPE_LEAN);
  ctx.lineTo(x + width - TAPE_LEAN, y);
  ctx.lineTo(x + width, y + height - TAPE_LEAN);
  ctx.lineTo(x + TAPE_LEAN, y + height);
  ctx.closePath();
  ctx.fillStyle = KEEPSAKE_COLORS.tape;
  ctx.fill();
}

function paintDrawing(ctx: KeepsakeCanvasContext, doodle: Doodle, box: PlacedBox): void {
  ctx.save();
  ctx.translate(box.x, box.y);
  // Not paintDoodle: that clears its box first, which would punch a hole in the card.
  paintStrokes(ctx, doodle, {
    inks: DOODLE_INKS,
    box: { width: box.width, height: box.height, lineWidth: box.width * STROKE_RATIO },
  });
  ctx.restore();
}

function paintArrow(ctx: KeepsakeCanvasContext, centre: number, item: { y: number; size: number }): void {
  const { y, size } = item;
  const head = size * 0.28;
  const tip = y + size * 0.88;
  ctx.strokeStyle = KEEPSAKE_COLORS.marker;
  ctx.lineWidth = size * 0.12;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(centre, y + size * 0.12);
  ctx.lineTo(centre, tip);
  ctx.moveTo(centre - head, tip - head);
  ctx.lineTo(centre, tip);
  ctx.lineTo(centre + head, tip - head);
  ctx.stroke();
}

function paintText(ctx: KeepsakeCanvasContext, centre: number, item: PlacedText): void {
  ctx.font = item.font;
  ctx.fillStyle = item.color;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.direction = item.direction;
  item.lines.forEach((line, index) => ctx.fillText(line, centre, item.y + index * item.lineHeight));
}

function paintItem(ctx: KeepsakeCanvasContext, item: PlacedItem, centre: number): void {
  switch (item.kind) {
    case "text":
      return paintText(ctx, centre, item);
    case "card":
      return paintCard(ctx, item);
    case "tape":
      return paintTape(ctx, item);
    case "doodle":
      return paintDrawing(ctx, item.doodle, item);
    case "arrow":
      return paintArrow(ctx, centre, item);
  }
}

export function paintKeepsake(ctx: KeepsakeCanvasContext, layout: KeepsakeLayout): void {
  paintPaper(ctx, layout.width, layout.height);
  for (const item of layout.items) paintItem(ctx, item, layout.width / 2);
}
