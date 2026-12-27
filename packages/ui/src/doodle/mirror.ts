// The phone's own copy of a drawing, in sessionStorage, so a reload or a dropped socket does not
// lose it. Each game builds its own key, and the key has to name the room, the game and the
// drawing: a room plays many games, and an old drawing must never come back in a new one.
import { doodleSchema, type Doodle } from "@opg/sdk";

/**
 * Best-effort read; null when there is nothing, or on any parse, validation or access failure
 * (a private window, or a shape from an older encoding). sessionStorage is client-controlled, so
 * it is parsed with the same schema the room uses.
 */
export function readDoodleMirror(key: string): Doodle | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return null;
    const result = doodleSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Write before sending, so a blip between the two leaves the pad ahead of the room, not behind. */
export function writeDoodleMirror(key: string, doodle: Doodle): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(doodle));
  } catch {
    // private window, or storage full: the drawing still lives in phone state until submit.
  }
}

/**
 * The copy a remounting pad picks up again: one holding at least everything the room has already
 * accepted. Level with the room's count is the ordinary reconnect; ahead of it is that drawing
 * plus whatever the blip swallowed. A copy behind the count is some older, shorter version, and
 * picking that up would put the pad and the room out of step for good.
 */
export function restoreDoodleMirror(key: string, ackCount: number): Doodle | undefined {
  const mirrored = readDoodleMirror(key);
  return mirrored !== null && mirrored.s.length >= ackCount ? mirrored : undefined;
}
