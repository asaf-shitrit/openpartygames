import type { PlayerSummary } from "@opg/protocol";
import type { Keepsake, KeepsakeBlock, KeepsakeDirection } from "@opg/ui";
import { format } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchLinkView } from "../state";
import { linkLabel, nameOf } from "./common";

/** Smaller than a page-wide drawing: a chain stacks up to three of them. */
const DRAWING_SIZE = 620;

export interface ChainKeepsakeInput {
  links: readonly SketchLinkView[];
  /** Whose chain it is, or null when nobody's. */
  ownerId: string | null;
  players: readonly PlayerSummary[];
  t: Dictionary;
  dir: KeepsakeDirection;
}

function contentOf(link: SketchLinkView): KeepsakeBlock {
  return link.doodle === null
    ? { kind: "words", text: link.text ?? "" }
    : { kind: "drawing", doodle: link.doodle, size: DRAWING_SIZE };
}

/** The strip a saved chain becomes: every link under its author's name, red arrows between. */
export function chainKeepsake({ links, ownerId, players, t, dir }: ChainKeepsakeInput): Keepsake {
  const owner = nameOf(players, ownerId ?? "", t.common.someone);
  const blocks: KeepsakeBlock[] = [{ kind: "heading", text: format(t.sketchPhone.chainOfName, { name: owner }) }];
  links.forEach((link, index) => {
    if (index > 0) blocks.push({ kind: "arrow" });
    const author = nameOf(players, link.authorId, t.common.someone);
    blocks.push({ kind: "note", text: linkLabel(t, link.kind, author) }, contentOf(link));
  });
  return { gameName: t.sketchPhone.title, direction: dir, blocks };
}
