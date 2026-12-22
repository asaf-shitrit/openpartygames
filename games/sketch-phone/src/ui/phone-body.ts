// What every phase of the phone screen is handed, and the column it lays itself out in.
import type { CSSProperties } from "react";
import type { PlayerRoomView, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import type { SketchAction, SketchPlayerView } from "../state";

export interface BodyProps {
  view: SketchPlayerView;
  room: PlayerRoomView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  send: (action: SketchAction) => void;
  /** True when this room has no shared screen, so the phone carries the chain. */
  noTv: boolean;
}

/** Fills the phone, so an action given `BOTTOM` sits at the bottom edge; grows past it if it must. */
export const COLUMN: CSSProperties = { flex: "1 0 auto", display: "flex", flexDirection: "column", gap: 14 };
export const BOTTOM: CSSProperties = { marginTop: "auto" };

/**
 * The width of a square drawing on a phone: `most` where there is room for it, less on a short
 * phone once `others`, the height everything else on the screen takes, is paid for.
 */
export function drawingWidth(most: number, least: number, others: number): string {
  return `min(${most}px, 100%, max(${least}px, calc(100dvh - ${others}px)))`;
}
