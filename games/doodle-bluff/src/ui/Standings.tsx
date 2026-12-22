// The standings strip under the TV reveal: every player's place and total on one line, once the
// round's points are in.
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { formatPoints } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import { nameOf } from "./common";

export interface Standing {
  id: PlayerId;
  /** 1 for the lead; players on the same total share a place. */
  place: number;
  total: number;
}

export function standingsOf(playerIds: readonly PlayerId[], totals: Record<PlayerId, number>): Standing[] {
  const totalOf = (id: PlayerId) => totals[id] ?? 0;
  const placeOf = (id: PlayerId) => 1 + playerIds.filter((other) => totalOf(other) > totalOf(id)).length;
  const byPlace = [...playerIds];
  byPlace.sort((a, b) => totalOf(b) - totalOf(a));
  return byPlace.map((id) => ({ id, place: placeOf(id), total: totalOf(id) }));
}

const STRIP: CSSProperties = {
  marginTop: "auto",
  display: "flex",
  alignItems: "baseline",
  gap: 22,
  padding: "10px 24px",
  background: "var(--opg-card)",
  border: "4px solid var(--opg-ink)",
  borderRadius: "var(--opg-radius-button)",
  fontSize: 28,
  fontWeight: 700,
  lineHeight: 1.25,
};

/** The podium is in full ink; everyone under it is quieter. */
const PODIUM = 3;

export function Standings({ playerIds, totals, players }: { playerIds: readonly PlayerId[]; totals: Record<PlayerId, number>; players: PlayerSummary[] }) {
  const { t } = useLocale();
  return (
    <div style={STRIP} data-testid="standings">
      <div style={{ flexShrink: 0, color: "var(--opg-ink-secondary)" }}>{t.doodleBluff.standingsLabel}</div>
      <div style={{ display: "flex", flexWrap: "wrap", columnGap: 26 }}>
        {standingsOf(playerIds, totals).map(({ id, place, total }) => (
          <div key={id} style={{ display: "flex", gap: 8, color: place > PODIUM ? "var(--opg-ink-secondary)" : undefined }}>
            <span style={{ color: place === 1 ? "var(--opg-marker-text)" : undefined }}>{place}.</span>
            <bdi>{nameOf(players, id, t.common.someone)}</bdi>
            <span>{formatPoints(total)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
