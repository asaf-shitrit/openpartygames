import { useState } from "react";

/**
 * Latches an action pending on the tap and clears it when `settledBy` changes. `onSkip` and
 * `onEnd` are fire-and-forget socket sends, so without a latch a VIP on a slow link taps twice
 * and skips two phases of a live game. What clears the latch has to be the server's own word:
 * a fixed cooldown is wrong in both directions, re-enabling before a slow room has advanced
 * and making a fast one wait for nothing.
 */
export function usePendingUntil(
  settledBy: string,
  action: () => void,
): [boolean, () => void] {
  const [pending, setPending] = useState(false);
  // Adjusted during render against a newly-arrived prop — React's documented pattern for
  // resetting state when a prop changes, and the one `PhoneVipControls` uses for the same
  // job. Nothing outside React observes it, so it is not an effect.
  const [lastSettledBy, setLastSettledBy] = useState(settledBy);
  if (lastSettledBy !== settledBy) {
    setLastSettledBy(settledBy);
    if (pending) setPending(false);
  }
  const trigger = () => {
    if (pending) return;
    setPending(true);
    action();
  };
  return [pending, trigger];
}
