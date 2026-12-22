// The four reactions, drawn like the avatars: ink outline, flat fill, a slightly uneven hand.
// Each is told apart by its drawing; the fill only helps.
import type { ReactNode } from "react";
import type { ReactionId } from "@opg/protocol";

const INK = "#2B2B2B";

const HAHA = (
  <>
    <path d="M51 9c24 0 40 17 40 41S75 92 50 92 9 75 9 51 27 9 51 9z" fill="#FFE45C" />
    <path d="M22 42q9-12 18 0M60 42q9-12 18 0" fill="none" />
    <path d="M25 54h50c0 17-10 27-25 27S25 71 25 54z" fill={INK} />
    <path d="M38 74q12-9 24 0-12 9-24 0z" fill="#FFA8A8" stroke="none" />
  </>
);

const WHOA = (
  <>
    <path d="M50 11c23 0 40 17 40 40S74 92 50 92 10 74 10 51 27 11 50 11z" fill="#A3CCFF" />
    <path d="M23 27q8-8 17-4M60 23q9-4 17 4" fill="none" />
    <circle cx="33" cy="43" r="7" fill="#FFFFFF" />
    <circle cx="67" cy="43" r="7" fill="#FFFFFF" />
    <path d="M50 58c8 0 12 6 12 13s-4 13-12 13-12-6-12-13 4-13 12-13z" fill={INK} />
  </>
);

const CLAP = (
  <>
    <path
      d="M17 62 35 36c4-6 12-1 9 5l-4 8 17-24c4-6 13 0 9 6L54 50c-1 14-6 30-17 35-14 6-28-9-20-23z"
      fill="#FFBE7A"
    />
    <path
      d="M83 66 73 38c-2-7-11-4-10 3l1 8-9-20c-3-7-13-2-10 5l8 22c-5 12-7 25 1 34 11 11 32 0 29-24z"
      fill="#FFFFFF"
    />
    <path d="M50 5v10M27 11l5 9M75 10l-6 9" fill="none" />
  </>
);

const SUS = (
  <>
    <path d="M49 10c24-1 41 16 41 40S75 91 50 91 10 75 10 51 26 11 49 10z" fill="#93E3C9" />
    <path d="M20 38l21 4M58 32q10-10 21-3" fill="none" />
    <path d="M22 49h20M59 49h20" fill="none" />
    <circle cx="37" cy="53" r="5" fill={INK} stroke="none" />
    <circle cx="74" cy="53" r="5" fill={INK} stroke="none" />
    <path d="M34 76q14-9 32-3" fill="none" />
  </>
);

const DRAWINGS = {
  haha: HAHA,
  whoa: WHOA,
  clap: CLAP,
  sus: SUS,
} satisfies Record<ReactionId, ReactNode>;

export interface ReactionIconProps {
  reaction: ReactionId;
  size: number;
}

/** Decorative: whatever shows it says the word beside it, or is itself hidden. */
export function ReactionIcon({ reaction, size }: ReactionIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      data-reaction={reaction}
      stroke={INK}
      strokeWidth={6}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      {DRAWINGS[reaction]}
    </svg>
  );
}
