// The "2× Final Round!" badge and the one beat that announces it. TvHeader and PhoneStrip draw the
// badge beside the round number, so every phase of the round carries it; a game only says how many
// doubled rounds are left (`doubledRoundsLeft` in @opg/sdk).
import type { CSSProperties, Ref, RefObject } from "react";
import { createContext, useContext, useEffect, useRef } from "react";
import { FINAL_ROUND_MULTIPLIER } from "@opg/sdk";
import { useLocale } from "@opg/i18n";
import { SR_ONLY } from "./sr-only";

const BADGE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  flexShrink: 0,
  background: "var(--opg-highlight)",
  borderRadius: "var(--opg-radius-button)",
  color: "var(--opg-ink)",
  lineHeight: 1.15,
  whiteSpace: "nowrap",
  transform: "rotate(-2deg)",
};

const SIZES = {
  tv: { box: { gap: 14, padding: "6px 24px", border: "4px solid var(--opg-ink)", fontSize: 40 }, times: 52 },
  phone: {
    box: {
      gap: "0 6px",
      padding: "1px 10px",
      border: "3px solid var(--opg-ink)",
      fontSize: 17,
      // One line until the text is enlarged; then it wraps inside its outline instead of running
      // off the phone, and never narrower than its longest word.
      flexWrap: "wrap",
      whiteSpace: "normal",
      minWidth: "min-content",
      maxWidth: "100%",
    },
    times: 21,
  },
} satisfies Record<"tv" | "phone", { box: CSSProperties; times: number }>;

export interface FinalRoundBadgeProps {
  /** Doubled rounds left, this one included. */
  roundsLeft: number;
  size: keyof typeof SIZES;
  ref?: Ref<HTMLDivElement>;
}

export function FinalRoundBadge({ roundsLeft, size, ref }: FinalRoundBadgeProps) {
  const { t } = useLocale();
  const { box, times } = SIZES[size];
  const copy = t.kit.finalRound;
  return (
    <div ref={ref} className="opg-marker" style={{ ...BADGE, ...box }}>
      <bdi dir="ltr" style={{ fontSize: times }}>
        {FINAL_ROUND_MULTIPLIER}×
      </bdi>
      <span>{roundsLeft > 1 ? copy.several : copy.last}</span>
      <span style={SR_ONLY}>{copy.pointsDoubled}</span>
    </div>
  );
}

/**
 * Calls `announce` once as each doubled round starts. A screen that mounts inside one (a
 * reconnect, a reload) stays quiet, like every other live beat.
 */
export function useFinalRoundStart(roundsLeft: number | null, announce: () => void): void {
  const seen = useRef(roundsLeft);
  const announceRef = useRef(announce);
  useEffect(() => {
    announceRef.current = announce;
  });
  useEffect(() => {
    if (seen.current === roundsLeft) return;
    seen.current = roundsLeft;
    if (roundsLeft !== null) announceRef.current();
  }, [roundsLeft]);
}

export interface PhoneFinalRound {
  roundsLeft: number;
  badgeRef: RefObject<HTMLDivElement | null>;
}

/** Set by PhoneScreen and read by PhoneStrip, the way the room code is. */
export const FinalRoundContext = createContext<PhoneFinalRound | null>(null);

export function usePhoneFinalRound(): PhoneFinalRound | null {
  return useContext(FinalRoundContext);
}
