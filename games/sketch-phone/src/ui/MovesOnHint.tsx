// "Moves on by itself in 25", counting down with the timer above it.
import { useEffect, useState } from "react";
import { msUntilNextSecond, secondsLeft } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";

/** Re-renders its component on each whole second until the deadline. */
function useEachSecond(deadline: number | null, now: number): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (deadline === null || now >= deadline) return undefined;
    const id = window.setTimeout(() => setTick((tick) => tick + 1), msUntilNextSecond(deadline, now));
    return () => window.clearTimeout(id);
  }, [deadline, now]);
}

export function MovesOnHint({ deadline, clock }: { deadline: number | null; clock: ServerClock }) {
  const { t } = useLocale();
  const now = clock.now();
  useEachSecond(deadline, now);
  const seconds = secondsLeft(deadline, now);
  if (seconds === null) return null;
  return (
    <div style={{ fontSize: 16, fontWeight: 700, textAlign: "center", color: "var(--opg-ink-secondary)" }}>
      {format(t.sketchPhone.movesOnIn, { seconds })}
    </div>
  );
}
