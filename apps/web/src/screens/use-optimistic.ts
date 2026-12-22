import { useState } from "react";

/**
 * Whether the server has caught up with the choice being shown, which is the one moment the
 * optimistic value has nothing left to add. Deliberately not "any newer value wins": a VIP
 * who taps twice while the first send is still in flight is answered by the echo of the tap
 * *before* their last one, and dropping the optimistic value there would flip the switch
 * back under their thumb. It stands until the room agrees with it.
 */
function caughtUp<T>(pending: T | null, committed: T): boolean {
  return pending !== null && pending === committed;
}

/**
 * Shows a locally chosen value immediately instead of waiting for the server to echo it
 * back. Every VIP toggle here (`onSetPack`, `onSetLocked`, `onSetSharedScreen`) is a
 * fire-and-forget socket send with nothing rendered from but the view the server last
 * confirmed, so on a slow link a tapped Switch held its old state through the whole round
 * trip — the natural response to an apparently unresponsive toggle is to tap it again,
 * which flips it straight back. The optimistic value clears itself the moment the
 * committed value (the next view) catches up to it, so a slow *or rejected* change
 * settles back onto whatever the server actually holds rather than getting stuck showing
 * a choice that never took.
 */
export function useOptimistic<T>(committed: T): [T, (next: T) => void] {
  const [pending, setPending] = useState<T | null>(null);
  // Clearing a stale optimistic value against a newly-arrived prop, not synchronizing
  // with anything outside React, so this adjusts state during render rather than in an
  // effect — React's own documented pattern for "resetting state when a prop changes":
  // a state-held copy of the previous prop, compared and updated in the render body
  // itself (not a ref, which the render phase must not read or write). Conditional, so
  // it bails out the instant the two agree instead of looping.
  const [lastCommitted, setLastCommitted] = useState(committed);
  if (lastCommitted !== committed) {
    setLastCommitted(committed);
    if (caughtUp(pending, committed)) setPending(null);
  }
  return [pending ?? committed, setPending];
}
