import { describe, expect, it } from "vitest";
import { layoutKeepsake } from "./keepsake-layout";
import { paintKeepsake } from "./keepsake-paint";
import { recordingKeepsakeContext } from "../fixtures/keepsake";

const FONTS = { marker: "Marker", body: "Body" };

function painted() {
  const recording = recordingKeepsakeContext();
  const layout = layoutKeepsake(
    {
      gameName: "Game",
      direction: "ltr",
      blocks: [
        { kind: "drawing", doodle: { v: 1, s: [{ c: 2, d: 1, g: 0, p: [0, 0, 1023, 1023] }] }, size: 600, taped: true },
        { kind: "arrow" },
        { kind: "words", text: "חתול" },
      ],
    },
    FONTS,
    (text) => text.length * 20,
  );
  paintKeepsake(recording.ctx, layout);
  return { ...recording, layout };
}

describe("paintKeepsake", () => {
  it("covers the whole picture in paper first, so nothing is see-through", () => {
    const { calls, layout } = painted();
    expect(calls[0]).toEqual({ op: "fillRect", args: [0, 0, layout.width, layout.height] });
  });

  it("never clears: a drawing goes on top of its card, not through it", () => {
    expect(painted().calls.some((call) => call.op === "clearRect")).toBe(false);
  });

  it("strokes the drawing in its own ink and the arrow in marker red", () => {
    const inks = painted().strokes;
    expect(inks).toContain("#2F6FB5");
    expect(inks).toContain("#d7372b");
  });

  it("sets each text's direction before painting it", () => {
    expect(painted().texts).toEqual([
      { text: "חתול", direction: "rtl" },
      { text: "Game · openpartygames.org", direction: "ltr" },
    ]);
  });
});
