// Works out, on the phone alone, that the clock ran out on a link the player had not handed in.
// The room keeps no record of it: at the deadline it takes whatever is there and starts the next
// round at once. So the phone watches for it from its own side, in two parts. From 0:00 until the
// room moves on it shows "Time's up!" in place of the finished round, and then holds it for a
// moment over the round that has begun. The room's timers never change; the hold is a short piece
// of the next round's own time.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ServerClock } from "@opg/ui";
import type { SketchPlayerView } from "../state";

/** How long "Time's up!" stays once the next round has begun: long enough to read one line. */
export const TIMES_UP_HOLD_MS = 2_000;
/**
 * How far from the deadline a round may close and still have closed because of it: the phone's
 * idea of the room's clock is a little off. Any earlier, the VIP skipped the round.
 */
const CLOCK_SLACK_MS = 1_000;

/** The round that ran out: the last the player saw of it. */
export interface RanOut {
  view: SketchPlayerView;
  deadline: number;
}

interface Held extends RanOut {
  until: number;
}

export function isWorking(view: SketchPlayerView): boolean {
  return view.phase === "write" || view.phase === "draw" || view.phase === "describe";
}

/** Whether the player has a link of their own that the room is still waiting for. */
function owesLink(view: SketchPlayerView): boolean {
  return isWorking(view) && view.myLinkId !== null && !view.myDone;
}

/** The round on screen, if its time is gone and its link is not in. */
export function ranOutNow(view: SketchPlayerView, deadline: number | null, now: number): RanOut | null {
  if (deadline === null || now < deadline || !owesLink(view)) return null;
  return { view, deadline };
}

/** Renders again at `at`, when nothing else would. */
function useWakeAt(at: number | null, clock: ServerClock): void {
  const [, wake] = useState(0);
  useEffect(() => {
    if (at === null) return undefined;
    const wait = at - clock.now();
    if (wait <= 0) return undefined;
    const id = window.setTimeout(() => wake((count) => count + 1), wait);
    return () => window.clearTimeout(id);
  }, [at, clock]);
}

export function useTimesUp(view: SketchPlayerView, deadline: number | null, clock: ServerClock): RanOut | null {
  const [held, setHeld] = useState<Held | null>(null);
  const before = useRef({ view, deadline });

  // Before the paint, so the next round never flashes up ahead of the message about this one.
  useLayoutEffect(() => {
    const last = before.current;
    before.current = { view, deadline };
    if (last.view.myLinkId === view.myLinkId) return;
    const now = clock.now();
    const closed = ranOutNow(last.view, last.deadline, now + CLOCK_SLACK_MS);
    setHeld(closed === null ? null : { ...closed, until: now + TIMES_UP_HOLD_MS });
  }, [view, deadline, clock]);

  useWakeAt(owesLink(view) ? deadline : null, clock);
  useWakeAt(held === null ? null : held.until, clock);

  const now = clock.now();
  if (held !== null && now < held.until) return held;
  return ranOutNow(view, deadline, now);
}
