import { KEEPSAKE_BODY_WIDTH } from "@opg/ui";
import type { Keepsake, KeepsakeDirection } from "@opg/ui";
import { format } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { DoodleGalleryEntry } from "../state";

export interface DrawingKeepsakeInput {
  entry: DoodleGalleryEntry;
  /** The artist's name as the room shows it. */
  name: string;
  t: Dictionary;
  dir: KeepsakeDirection;
}

/** The picture a saved drawing becomes: the drawing, its real title, and who drew it. */
export function drawingKeepsake({ entry, name, t, dir }: DrawingKeepsakeInput): Keepsake {
  return {
    gameName: t.doodleBluff.title,
    direction: dir,
    blocks: [
      { kind: "drawing", doodle: entry.doodle, size: KEEPSAKE_BODY_WIDTH, taped: true },
      { kind: "title", text: entry.title },
      { kind: "note", text: format(t.doodleBluff.drawnBy, { name }) },
    ],
  };
}
