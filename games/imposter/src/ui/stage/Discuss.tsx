// No-TV stage for the table talk: who is in the game, as a glance. Whether anyone spoke, or
// what they said, is out loud at the table and never here.
import type { CSSProperties } from "react";
import type { PlayerSummary } from "@opg/protocol";
import { Avatar } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { ImposterHostView } from "../../state";
import { avatarOf, nameOf } from "./common";

const WRAP: CSSProperties = {
  boxSizing: "border-box",
  padding: "10px 12px",
  display: "flex",
  flexDirection: "column",
  gap: 8,
  background: "var(--opg-card)",
  border: "3px solid var(--opg-ink)",
  borderRadius: "22px 8px 20px 10px / 10px 20px 8px 22px",
};

const LABEL: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: "var(--opg-ink-secondary)",
  letterSpacing: "0.02em",
};

const ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

export interface StageDiscussProps {
  view: ImposterHostView;
  players: PlayerSummary[];
}

/** The stage region during the table talk. */
export function StageDiscuss({ view, players }: StageDiscussProps) {
  const { t } = useLocale();
  return (
    <div style={WRAP}>
      <div style={LABEL}>{t.imposter.discuss.atTheTable}</div>
      <div style={ROW}>
        {view.playerIds.map((id) => (
          <Avatar
            key={id}
            id={avatarOf(players, id)}
            size={40}
            alt={format(t.imposter.avatarAlt, { name: nameOf(players, id, t.common.someone) })}
          />
        ))}
      </div>
    </div>
  );
}
