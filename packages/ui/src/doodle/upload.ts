// Sending a drawing from the pad to the room, a few strokes at a time.
//
// The cursor (`from`) is where the room's own copy ends. The rules take a chunk only when its
// `from` is exactly that number and drop it in silence otherwise (`editDoodle` in @opg/sdk), so
// the cursor moves on what was sent and on the room's own count, never on the pad's.
import { MAX_MESSAGE_LENGTH } from "@opg/protocol";
import { MAX_POINTS_PER_CHUNK, type Doodle, type DoodleEdit, type Stroke } from "@opg/sdk";

/** How a game words the two actions that change one drawing. */
export interface StrokeActions<Action extends DoodleEdit> {
  strokes: (from: number, strokes: Stroke[]) => Action;
  truncate: (from: number, to: number) => Action;
}

/**
 * Groups strokes into chunks that each cross the wire whole. `frameLength` is the serialized
 * message with no strokes in it. Two bounds: a chunk's message must fit `MAX_MESSAGE_LENGTH`
 * (`parseClientMessage` drops a longer one in silence, which is how a dense scribble froze the
 * drawing for the rest of the phase) and its points must fit `MAX_POINTS_PER_CHUNK` (the rules
 * refuse more). Both are needed, in opposite directions: 400 dense points serialize past the
 * message, and 400 one-pixel points pass the message and fail the rules.
 */
export function splitStrokes(strokes: readonly Stroke[], frameLength: number): Stroke[][] {
  const chunks: Stroke[][] = [];
  let current: Stroke[] = [];
  let chars = 0;
  let points = 0;
  for (const stroke of strokes) {
    const strokeChars = JSON.stringify(stroke).length;
    const strokePoints = stroke.p.length / 2;
    // `current.length` is the commas between this stroke and the ones already in the chunk.
    const overFrame = frameLength + chars + strokeChars + current.length > MAX_MESSAGE_LENGTH;
    if (current.length > 0 && (overFrame || points + strokePoints > MAX_POINTS_PER_CHUNK)) {
      chunks.push(current);
      current = [];
      chars = 0;
      points = 0;
    }
    // A stroke always goes in, even alone and over a bound: it cannot be split, and one stroke at
    // MAX_POINTS_PER_STROKE is far under the message cap, so the rules' own stroke caps keep this safe.
    current.push(stroke);
    chars += strokeChars;
    points += strokePoints;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * The strokes past `from`, in chunks that each fit one game action. Measured with the largest
 * cursor any of them can carry, so no chunk's own digits outgrow it.
 */
export function strokeChunks(
  strokes: readonly Stroke[],
  from: number,
  strokesAction: StrokeActions<DoodleEdit>["strokes"],
): Stroke[][] {
  const action = strokesAction(Math.max(from, strokes.length), []);
  return splitStrokes(strokes.slice(from), JSON.stringify({ t: "game-action", action }).length);
}

export interface SendStrokesParams<Action extends DoodleEdit> {
  send: (action: Action) => void;
  actions: StrokeActions<Action>;
  /** How many of the drawing's strokes the room is believed to hold. */
  from: number;
  doodle: Doodle;
  /**
   * What a pad holding fewer strokes than the room means (issue #37). False, the default: a lost
   * mirror, so send nothing rather than throw away strokes the artist never chose to remove. True
   * only once the pad is known to have started from everything the room holds: an undo or a clear.
   */
  canTruncate?: boolean;
}

/** Sends the room whatever it does not have yet, or an undo. Returns the new cursor. */
export function sendStrokes<Action extends DoodleEdit>({
  send,
  actions,
  from,
  doodle,
  canTruncate = false,
}: SendStrokesParams<Action>): number {
  if (doodle.s.length < from) {
    if (!canTruncate) return from;
    send(actions.truncate(from, doodle.s.length));
    return doodle.s.length;
  }
  let cursor = from;
  for (const chunk of strokeChunks(doodle.s, from, actions.strokes)) {
    send(actions.strokes(cursor, chunk));
    cursor += chunk.length;
  }
  return cursor;
}
