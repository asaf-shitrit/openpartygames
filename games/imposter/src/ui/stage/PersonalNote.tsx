// A no-TV phone's own line under the stage: who you are, how it went for you, and what it paid.
// The stage above already draws the room's ceremony, so this stays one row high. A shared-screen
// room gives the same news a whole card instead (../PhoneReveal.tsx, ../PhoneResult.tsx).
import type { CSSProperties, ReactNode, RefObject } from "react";
import type { PlayerSummary } from "@opg/protocol";
import { Avatar, Marker, PINNED_BAR_STYLE, StickyNote } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import { ROOM_FOR_WORDS } from "./common";

interface YouRowProps {
  me: PlayerSummary | null;
  headline: string;
  /** Under the headline, when the stage has not already said it. */
  sub?: string;
  /** What the word paid this player, on the note's far side. */
  points?: string;
  level: 1 | 2;
  /** Drawn behind the words, e.g. confetti. */
  celebration?: ReactNode;
}

const ROW: CSSProperties = {
  position: "relative",
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "4px 12px",
};

const STICKY_ROW: CSSProperties = { ...ROW, padding: "12px 16px" };

/** The stickers and confetti fan out past the row: contained, and never in the way of a tap. */
const CELEBRATION: CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "hidden",
  pointerEvents: "none",
};

function Celebration({ children }: { children?: ReactNode }) {
  if (children === undefined) return null;
  return (
    <div data-testid="note-celebration" style={CELEBRATION}>
      {children}
    </div>
  );
}

function YouRow({ me, headline, sub, points, level, celebration }: YouRowProps) {
  const { t } = useLocale();
  const name = me?.name ?? t.imposter.meFallback;
  return (
    <>
      <Celebration>{celebration}</Celebration>
      <Avatar
        id={me?.avatar ?? null}
        size={44}
        alt={format(t.imposter.avatarAlt, { name })}
        style={{ position: "relative", flexShrink: 0 }}
      />
      <div style={{ ...ROOM_FOR_WORDS, position: "relative" }}>
        <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.25 }}>
          {format(t.imposter.result.nameYou, { name })}
        </div>
        <Marker size={22} level={level}>
          {headline}
        </Marker>
        {sub === undefined ? null : <div style={{ fontSize: 16, lineHeight: 1.3 }}>{sub}</div>}
      </div>
      {points === undefined ? null : (
        <Marker size={30} style={{ position: "relative", flexShrink: 0, marginInlineStart: "auto" }}>
          {points}
        </Marker>
      )}
    </>
  );
}

export interface PersonalNoteProps extends YouRowProps {
  /** Draws the row on a sticky note rather than straight on the page. */
  sticky?: boolean;
  noteRef: RefObject<HTMLDivElement | null>;
}

/** Pinned to the bottom edge, so it is on screen even where the stage makes the page scroll. */
export function PersonalNote({ sticky = false, noteRef, ...row }: PersonalNoteProps) {
  return (
    <div data-testid="own-result" style={{ ...PINNED_BAR_STYLE, marginTop: "auto" }}>
      <div ref={noteRef} style={sticky ? undefined : ROW}>
        {sticky ? (
          <StickyNote tilt={-1} style={STICKY_ROW}>
            <YouRow {...row} />
          </StickyNote>
        ) : (
          <YouRow {...row} />
        )}
      </div>
    </div>
  );
}
