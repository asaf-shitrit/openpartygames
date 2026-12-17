// An info page (credits, privacy) on the TV stage, or in a phone column when the stage is too small.
import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { Stage } from "@opg/ui";

/**
 * The smallest stage scale these pages are drawn at. Their body text is 30–34px on the
 * 1920x1080 stage, so below half scale it lands under the phone's 16px floor: a phone, an iPad
 * in portrait or a narrow laptop window gets the phone layout instead of a letterboxed TV.
 */
export const MIN_STAGE_SCALE = 0.5;

/** True when the 1920x1080 stage, fitted to a width x height viewport, is under MIN_STAGE_SCALE. */
export function stageTooSmall(width: number, height: number): boolean {
  return Math.min(width / 1920, height / 1080) < MIN_STAGE_SCALE;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function snapshot(): boolean {
  return stageTooSmall(window.innerWidth, window.innerHeight);
}

/** Re-renders when the viewport crosses the floor, so rotating a tablet swaps the layout. */
export function useStageTooSmall(): boolean {
  return useSyncExternalStore(subscribe, snapshot);
}

export interface StagedPageProps {
  tv: ReactNode;
  phone: ReactNode;
}

export function StagedPage({ tv, phone }: StagedPageProps) {
  if (useStageTooSmall()) return phone;
  return <Stage>{tv}</Stage>;
}
