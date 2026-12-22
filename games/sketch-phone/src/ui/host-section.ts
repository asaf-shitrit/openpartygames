// What every phase of the TV screen is handed, and the box it fills under the header.
import type { CSSProperties } from "react";
import type { PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import type { SketchHostView } from "../state";

export interface SectionProps {
  view: SketchHostView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

/** Not `overflow: hidden`: the cards are tilted, and a clipping box would cut their corners off. */
export const BODY: CSSProperties = {
  flex: "1 1 0",
  position: "relative",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 24,
  minHeight: 0,
};

/** Notebook rules far enough apart for type read from a sofa. */
export const TV_RULE_GAP = 64;
