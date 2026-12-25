import type { Doodle } from "@opg/sdk";

/** A small, fixed drawing for "Can't draw? Send a squiggle": what a player who can't or won't draw hands in. */
export const SQUIGGLE_DOODLE: Doodle = {
  v: 1,
  s: [
    { c: 0, d: 420, g: 0, p: [200, 500, 120, -80, 120, 80, 120, -80, 120, 80, 120, -80] },
    { c: 0, d: 260, g: 120, p: [860, 300, -60, 120, -60, -120, -60, 120] },
  ],
};
