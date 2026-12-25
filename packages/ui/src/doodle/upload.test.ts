import { describe, expect, it, vi } from "vitest";
import { MAX_MESSAGE_LENGTH } from "@opg/protocol";
import { GAP_MS_CAP, MAX_INK_INDEX, MAX_POINTS_PER_CHUNK, STROKE_MS_CAP, totalPoints, type Doodle, type Stroke } from "@opg/sdk";
import { sendStrokes, splitStrokes, strokeChunks, type StrokeActions } from "./upload";

type TestAction =
  | { type: "strokes"; id: string; from: number; strokes: Stroke[] }
  | { type: "truncate"; id: string; from: number; to: number };

const ACTIONS: StrokeActions<TestAction> = {
  strokes: (from, strokes) => ({ type: "strokes", id: "d1", from, strokes }),
  truncate: (from, to) => ({ type: "truncate", id: "d1", from, to }),
};

/** One-pixel steps: few characters a point. */
function stroke(points: number): Stroke {
  return { c: 0, d: 10, g: 0, p: [0, 0, ...Array.from({ length: (points - 1) * 2 }, () => 1)] };
}

/** Zig-zags across the whole grid: the most characters a point can cost. */
function denseStroke(points: number): Stroke {
  const p = [1023, 1023];
  for (let i = 1; i < points; i += 1) p.push(...(i % 2 === 1 ? [-1023, -1023] : [1023, 1023]));
  return { c: MAX_INK_INDEX, d: STROKE_MS_CAP, g: GAP_MS_CAP, p };
}

function doodleOf(...strokes: Stroke[]): Doodle {
  return { v: 1, s: strokes };
}

/** The length of a message that is not a game action, as a live drawing's would be. */
function liveFrame(add: readonly Stroke[]): number {
  return JSON.stringify({ t: "live", id: "t3", keep: 12, add }).length;
}

describe("splitStrokes", () => {
  it("fills each message to the cap and never past it, whatever wraps the strokes", () => {
    const strokes = Array.from({ length: 30 }, () => denseStroke(12));
    const chunks = splitStrokes(strokes, liveFrame([]));
    expect(chunks.flat()).toEqual(strokes);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(liveFrame(chunk)).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    // Every chunk but the last is full: one more stroke would not have fitted.
    for (const chunk of chunks.slice(0, -1)) {
      expect(liveFrame([...chunk, denseStroke(12)])).toBeGreaterThan(MAX_MESSAGE_LENGTH);
    }
  });

  it("splits on the points the rules take when the message would hold more", () => {
    const chunks = splitStrokes([stroke(128), stroke(128), stroke(128), stroke(128)], 0);
    expect(chunks.map(totalPoints)).toEqual([384, 128]);
    expect(MAX_POINTS_PER_CHUNK).toBeLessThan(512);
  });

  it("has nothing to send for no strokes", () => {
    expect(splitStrokes([], 0)).toEqual([]);
  });
});

describe("strokeChunks", () => {
  it("takes only the strokes past the cursor", () => {
    const strokes = [stroke(2), stroke(3), stroke(4)];
    expect(strokeChunks(strokes, 1, ACTIONS.strokes)).toEqual([[strokes[1], strokes[2]]]);
    expect(strokeChunks(strokes, 3, ACTIONS.strokes)).toEqual([]);
  });
});

describe("sendStrokes", () => {
  it("sends every chunk from where the last one ended, and returns the new cursor", () => {
    const send = vi.fn<(action: TestAction) => void>();
    const doodle = doodleOf(stroke(2), stroke(300), stroke(300));
    expect(sendStrokes({ send, actions: ACTIONS, from: 0, doodle })).toBe(3);
    expect(send.mock.calls.map(([action]) => action)).toEqual([
      ACTIONS.strokes(0, [stroke(2), stroke(300)]),
      ACTIONS.strokes(2, [stroke(300)]),
    ]);
  });

  it("says nothing when the room has it all", () => {
    const send = vi.fn<(action: TestAction) => void>();
    expect(sendStrokes({ send, actions: ACTIONS, from: 1, doodle: doodleOf(stroke(2)) })).toBe(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("leaves the room's strokes alone when the pad holds fewer, unless it may undo", () => {
    const send = vi.fn<(action: TestAction) => void>();
    const shorter = { send, actions: ACTIONS, from: 3, doodle: doodleOf(stroke(2)) };
    expect(sendStrokes(shorter)).toBe(3);
    expect(send).not.toHaveBeenCalled();
    expect(sendStrokes({ ...shorter, canTruncate: true })).toBe(1);
    expect(send).toHaveBeenCalledExactlyOnceWith(ACTIONS.truncate(3, 1));
  });
});
