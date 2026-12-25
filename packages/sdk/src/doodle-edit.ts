// How a drawing in the room grows and shrinks while its artist is still at it. The phone sends the
// strokes the room has not seen in chunks, and undo or clear as a truncate.
import {
  MAX_POINTS_PER_DOODLE,
  MAX_STROKES_PER_DOODLE,
  type Doodle,
  type Stroke,
} from "./doodle";

/**
 * Rules-level bound on the points in one chunk. It is not what makes a chunk fit the wire: 400
 * dense points serialize past `MAX_MESSAGE_LENGTH`, and 400 one-pixel points pass the frame but
 * fail this. The phone splits on both (`splitStrokes` in @opg/ui).
 */
export const MAX_POINTS_PER_CHUNK = 400;

/** The part of a game's "strokes" and "truncate" actions that changes the drawing. */
export type DoodleEdit =
  | { type: "strokes"; from: number; strokes: readonly Stroke[] }
  | { type: "truncate"; from: number; to: number };

export function totalPoints(strokes: readonly Stroke[]): number {
  return strokes.reduce((sum, s) => sum + s.p.length / 2, 0);
}

/** Whether appending `chunk` to `existing` stays within every doodle cap. */
export function chunkFits(existing: Doodle, chunk: readonly Stroke[]): boolean {
  if (totalPoints(chunk) > MAX_POINTS_PER_CHUNK) return false;
  if (existing.s.length + chunk.length > MAX_STROKES_PER_DOODLE) return false;
  if (totalPoints(existing.s) + totalPoints(chunk) > MAX_POINTS_PER_DOODLE) return false;
  return true;
}

/**
 * The drawing after one edit, or null when the edit is refused. `from` must be exactly the
 * drawing's stroke count, so a stale or repeated edit (something else landed first) does nothing
 * instead of rewriting strokes. "strokes" only ever appends; only "truncate" shrinks, to a `to`
 * below `from`. Whose drawing it is, and whether it is still open, is for the game to check.
 */
export function editDoodle(doodle: Doodle, edit: DoodleEdit): Doodle | null {
  if (edit.from !== doodle.s.length) return null;
  if (edit.type === "strokes") {
    return chunkFits(doodle, edit.strokes) ? { v: 1, s: [...doodle.s, ...edit.strokes] } : null;
  }
  return edit.to < edit.from ? { v: 1, s: doodle.s.slice(0, edit.to) } : null;
}
