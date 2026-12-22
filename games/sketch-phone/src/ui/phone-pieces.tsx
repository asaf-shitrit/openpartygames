// Small pieces only the phone screens use: the yellow note, the section label and the row that
// says how many of the table are done.
import type { ReactNode } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Card, Icon, StickyNote } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import { TickedFaces } from "./pieces";

/** A yellow note across the bottom of the screen: an icon or a face, then one line. */
export function NoteBar({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <StickyNote tilt={-1} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px" }}>
      {icon}
      <div style={{ minWidth: 0, fontSize: 19, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{children}</div>
    </StickyNote>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--opg-ink-secondary)" }}>
      {children}
    </div>
  );
}

/** Who has handed in or voted, on a phone that has no TV to show it. */
export function ProgressStrip({ ids, doneIds, players }: {
  ids: readonly PlayerId[];
  doneIds: readonly PlayerId[];
  players: readonly PlayerSummary[];
}) {
  const { t } = useLocale();
  return (
    <Card
      variant="M"
      style={{
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        padding: "7px 10px",
        border: "3px solid var(--opg-ink)",
      }}
    >
      <div style={{ minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 3 }}>
        <TickedFaces ids={ids} doneIds={doneIds} players={players} size={26} tick={12} stacked />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", color: "var(--opg-ink-secondary)" }}>
        <span dir="ltr">{format(t.sketchPhone.counter, { count: doneIds.length, max: ids.length })}</span>
        <Icon name="check" size={16} />
      </div>
    </Card>
  );
}
