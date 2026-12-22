// The drawing as a sheet of paper stuck to the notebook: white, inked border, a little tilt and a
// strip of tape. The title, vote and reveal screens all hang the drawing up this way.
import type { ReactNode } from "react";
import type { DoodleReplay, ServerClock } from "@opg/ui";
import { Card, DoodleView, Tape } from "@opg/ui";
import type { Doodle } from "@opg/sdk";

/** The pad draws a 4px line on a 320px canvas. Shown bigger, the line has to grow with it. */
const PAD_SIDE = 320;
const PAD_LINE = 4;
const MIN_LINE = 3;

export function lineWidthFor(size: number): number {
  return Math.max(MIN_LINE, Math.round((size / PAD_SIDE) * PAD_LINE));
}

export interface DrawingSheetProps {
  /** Null between drawings: the sheet hangs there empty rather than the layout jumping. */
  doodle: Doodle | null;
  label: string;
  clock: ServerClock;
  replay?: DoodleReplay;
  /** The drawing's side, px. */
  size: number;
  width: number;
  height: number;
  tilt: number;
  taped?: boolean;
  /** Anything stuck on top of the drawing. */
  children?: ReactNode;
}

export function DrawingSheet({ doodle, label, clock, replay, size, width, height, tilt, taped = false, children }: DrawingSheetProps) {
  return (
    <Card tilt={tilt} style={{ boxSizing: "border-box", width, height, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {taped ? <Tape left={56} width={210} height={46} /> : null}
      {doodle === null ? null : (
        <DoodleView doodle={doodle} label={label} clock={clock} replay={replay} size={size} lineWidth={lineWidthFor(size)} />
      )}
      {children}
    </Card>
  );
}
