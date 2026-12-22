// The drawing on a phone: a sheet of paper as big as the screen can spare. The TV's is DrawingSheet.
import type { CSSProperties } from "react";
import type { Doodle } from "@opg/sdk";
import type { ServerClock } from "@opg/ui";
import { Card, DoodleView } from "@opg/ui";
import { lineWidthFor } from "./DrawingSheet";

export interface PhoneDrawingProps {
  doodle: Doodle | null;
  label: string;
  clock: ServerClock;
  /** The side it would like, px. */
  size: number;
  /** Height the rest of the screen needs. The drawing gives way so the main action stays in view. */
  reserve?: number;
  /** Never smaller than this: the page scrolls instead. */
  min?: number;
  style?: CSSProperties;
}

export function PhoneDrawing({ doodle, label, clock, size, reserve, min = 0, style }: PhoneDrawingProps) {
  if (doodle === null) return null;
  const width = reserve === undefined ? "auto" : `min(100%, clamp(${min}px, 100dvh - ${reserve}px, ${size}px))`;
  return (
    <Card variant="M" tilt={-0.6} style={{ boxSizing: "border-box", maxWidth: "100%", padding: 4, alignSelf: "center", width, ...style }}>
      <DoodleView doodle={doodle} label={label} clock={clock} size={size} lineWidth={lineWidthFor(size)} style={{ display: "block" }} />
    </Card>
  );
}
