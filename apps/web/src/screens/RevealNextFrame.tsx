// The VIP's way past a reveal, pinned under the game it moves on. design/PhoneNoTvRevealNext.dc.html.
import type { CSSProperties, ReactNode } from "react";
import type { ServerClock } from "@opg/ui";
import { Button, Icon, useMoment } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import { usePendingUntil } from "./use-pending-until";

const LANDED = [{ id: "landed", atMs: 0 }];

const BAR_STYLE: CSSProperties = {
  // Its frame gives this height up (`.opg-next-frame` in styles.css), so on a game that fits the
  // screen the bar sits under it. A longer one scrolls behind it, as behind the Start button.
  // The reaction buttons, when the reveal has them, are pinned below it.
  position: "sticky",
  bottom: "var(--opg-reactions-h, 0px)",
  zIndex: 2,
  boxSizing: "border-box",
  minHeight: "var(--opg-next-bar-h)",
  maxWidth: 480,
  margin: "0 auto",
  padding: "10px 18px 12px",
  background: "var(--opg-paper)",
};

interface NextBarProps {
  nextAt: number;
  clock: ServerClock;
  settledBy: string;
  onNext: () => void;
}

/** Holds its place from the start of the reveal, so nothing jumps when the button arrives. */
function NextBar({ nextAt, clock, settledBy, onNext }: NextBarProps) {
  const { t } = useLocale();
  const landed = useMoment(LANDED, nextAt, clock).index >= 0;
  const [pending, trigger] = usePendingUntil(settledBy, onNext);
  return (
    <div className="opg-root" style={{ ...BAR_STYLE, visibility: landed ? "visible" : "hidden" }}>
      <Button fullWidth disabled={!landed || pending} onClick={trigger}>
        <span>{t.picker.next}</span>
        <Icon name="arrow-right" size={24} color="var(--opg-paper)" />
      </Button>
    </div>
  );
}

export interface RevealNextFrameProps {
  /** When the reveal's main beat lands, or null when there is nothing for this phone to move on. */
  nextAt: number | null;
  clock: ServerClock;
  /** Identity of the round on screen; see `usePendingUntil`. */
  settledBy: string;
  onNext: () => void;
  children: ReactNode;
}

/** Always the same element around the game: a phase coming or going must not remount it. */
export function RevealNextFrame({ nextAt, clock, settledBy, onNext, children }: RevealNextFrameProps) {
  return (
    <div className={nextAt === null ? undefined : "opg-next-frame"}>
      {children}
      {nextAt === null ? null : (
        <NextBar nextAt={nextAt} clock={clock} settledBy={settledBy} onNext={onNext} />
      )}
    </div>
  );
}
