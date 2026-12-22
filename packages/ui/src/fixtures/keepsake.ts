import type { KeepsakeCanvasContext } from "../doodle/keepsake-paint";

/** A keepsake's drawing surface that only takes notes, since happy-dom has no 2D canvas. */
export function recordingKeepsakeContext() {
  const calls: { op: string; args: number[] }[] = [];
  const texts: { text: string; direction: CanvasDirection }[] = [];
  const strokes: (string | CanvasGradient | CanvasPattern)[] = [];
  const note = (op: string) => (...args: number[]) => {
    calls.push({ op, args });
  };
  const ctx: KeepsakeCanvasContext = {
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    font: "",
    textAlign: "start",
    textBaseline: "alphabetic",
    direction: "inherit",
    save: note("save"),
    restore: note("restore"),
    clearRect: note("clearRect"),
    fillRect: note("fillRect"),
    beginPath: note("beginPath"),
    closePath: note("closePath"),
    moveTo: note("moveTo"),
    lineTo: note("lineTo"),
    quadraticCurveTo: note("quadraticCurveTo"),
    translate: note("translate"),
    fill: note("fill"),
    stroke: () => {
      strokes.push(ctx.strokeStyle);
    },
    fillText: (text) => {
      texts.push({ text, direction: ctx.direction });
    },
    measureText: (text) => ({ width: text.length * 20 }),
  };
  return { ctx, calls, texts, strokes };
}
