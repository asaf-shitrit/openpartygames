import { describe, expect, it } from "vitest";
import { emptyDoodle, MAX_POINTS_PER_STROKE, MAX_STROKES_PER_DOODLE, type Doodle, type Stroke } from "./doodle";
import { chunkFits, editDoodle, MAX_POINTS_PER_CHUNK, totalPoints } from "./doodle-edit";

function stroke(points: number): Stroke {
  return { c: 0, d: 20, g: 0, p: [5, 5, ...Array.from({ length: (points - 1) * 2 }, () => 0)] };
}

function doodleOf(...strokes: Stroke[]): Doodle {
  return { v: 1, s: strokes };
}

describe("chunkFits", () => {
  it("counts points across strokes", () => {
    expect(totalPoints([stroke(4), stroke(6)])).toBe(10);
  });

  it("takes a chunk up to the point bound, and nothing over it", () => {
    const full = [stroke(100), stroke(100), stroke(100), stroke(100)];
    expect(totalPoints(full)).toBe(MAX_POINTS_PER_CHUNK);
    expect(chunkFits(emptyDoodle(), full)).toBe(true);
    expect(chunkFits(emptyDoodle(), [...full, stroke(1)])).toBe(false);
  });

  it("refuses a chunk that would take the drawing past its stroke or point cap", () => {
    const manyStrokes = doodleOf(...Array.from({ length: MAX_STROKES_PER_DOODLE }, () => stroke(1)));
    expect(chunkFits(manyStrokes, [stroke(1)])).toBe(false);
    const manyPoints = doodleOf(...Array.from({ length: 9 }, () => stroke(MAX_POINTS_PER_STROKE)));
    expect(chunkFits(manyPoints, [stroke(48)])).toBe(true);
    expect(chunkFits(manyPoints, [stroke(49)])).toBe(false);
  });
});

describe("editDoodle", () => {
  const two = doodleOf(stroke(2), stroke(3));

  it("appends strokes at the drawing's own count", () => {
    expect(editDoodle(two, { type: "strokes", from: 2, strokes: [stroke(4)] })).toEqual(
      doodleOf(stroke(2), stroke(3), stroke(4)),
    );
  });

  it("refuses strokes sent twice, or from ahead of the room", () => {
    expect(editDoodle(two, { type: "strokes", from: 1, strokes: [stroke(4)] })).toBeNull();
    expect(editDoodle(two, { type: "strokes", from: 3, strokes: [stroke(4)] })).toBeNull();
  });

  it("refuses strokes that do not fit", () => {
    const tooMany = Array.from({ length: 4 }, () => stroke(MAX_POINTS_PER_STROKE));
    expect(editDoodle(two, { type: "strokes", from: 2, strokes: tooMany })).toBeNull();
  });

  it("cuts back to a lower count, down to nothing", () => {
    expect(editDoodle(two, { type: "truncate", from: 2, to: 1 })).toEqual(doodleOf(stroke(2)));
    expect(editDoodle(two, { type: "truncate", from: 2, to: 0 })).toEqual(emptyDoodle());
  });

  it("refuses a stale truncate, and one that would not shrink the drawing", () => {
    expect(editDoodle(two, { type: "truncate", from: 3, to: 1 })).toBeNull();
    expect(editDoodle(two, { type: "truncate", from: 2, to: 2 })).toBeNull();
  });
});
