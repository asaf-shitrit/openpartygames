// The TV reveal's "The lies" table (design/TVDoodleBluffReveal.dc.html): one row per fake title,
// landing one at a time under the rows already there, so nothing on stage moves. Same shape as
// Real or Nah's table (games/real-or-nah/src/ui/HostReveal.tsx).
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Avatar, FxIn, Marker, Stamp } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { DoodleFooledTitle } from "../state";
import { avatarOf, nameOf } from "./common";
import { PickStamp } from "./PickStamp";
import { fooledAvatarSize } from "./reveal-layout";
import type { RevealDensity } from "./reveal-layout";

/** Title, NAH, written by, fooled, points. Rows are subgrids of it, so the columns line up. */
function gridStyle(density: RevealDensity): CSSProperties {
  return {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, max-content) minmax(0, 236px) auto",
    columnGap: 14,
    rowGap: density.rowGap,
    alignContent: "start",
  };
}

const ROW_SPAN: CSSProperties = {
  gridColumn: "1 / -1",
  display: "grid",
  gridTemplateColumns: "subgrid",
  alignItems: "center",
};

const QUIET: CSSProperties = { fontSize: 28, fontWeight: 700, lineHeight: 1.1, color: "var(--opg-ink-secondary)" };

function rowStyle(dud: boolean, index: number, density: RevealDensity): CSSProperties {
  return {
    ...ROW_SPAN,
    boxSizing: "border-box",
    minHeight: density.rowHeight,
    padding: `${density.rowPadding}px 18px`,
    background: dud ? "rgba(255, 255, 255, 0.6)" : "var(--opg-card)",
    border: dud ? "4px dashed var(--opg-muted)" : "4px solid var(--opg-ink)",
    borderRadius: index % 2 === 0 ? "var(--opg-radius-m)" : "var(--opg-radius-m-alt)",
  };
}

function Person({ id, players, t }: { id: PlayerId; players: PlayerSummary[]; t: Dictionary }) {
  const name = nameOf(players, id, t.common.someone);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
      <Avatar id={avatarOf(players, id)} size={40} alt={format(t.doodleBluff.avatarAlt, { name })} />
      <div style={{ minWidth: 0, fontSize: 28, fontWeight: 700, lineHeight: 1.1, overflowWrap: "anywhere" }}>{name}</div>
    </div>
  );
}

/** One victim by name; more than one as avatars, which is all that fits on a line. */
function Fooled({ ids, players, t }: { ids: readonly PlayerId[]; players: PlayerSummary[]; t: Dictionary }) {
  const [only, ...others] = ids;
  if (only === undefined) return <div style={QUIET}>{t.doodleBluff.fooledNobody}</div>;
  if (others.length === 0) return <Person id={only} players={players} t={t} />;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      {ids.map((id) => (
        <Avatar key={id} id={avatarOf(players, id)} size={fooledAvatarSize(ids.length)} alt={format(t.doodleBluff.avatarAlt, { name: nameOf(players, id, t.common.someone) })} />
      ))}
    </div>
  );
}

/** A title nobody at the table wrote is the house's, unless its author has left. */
function Author({ title, players, t }: { title: DoodleFooledTitle; players: PlayerSummary[]; t: Dictionary }) {
  if (title.authorId !== null) return <Person id={title.authorId} players={players} t={t} />;
  return <div style={QUIET}>{title.authorLeft === true ? t.common.someone : t.doodleBluff.houseTitle}</div>;
}

function LieTableRow({ title, index, live, players, density }: { title: DoodleFooledTitle; index: number; live: boolean; players: PlayerSummary[]; density: RevealDensity }) {
  const { t } = useLocale();
  const dud = title.fooledIds.length === 0;
  return (
    <FxIn live={live} preset="slideIn" style={rowStyle(dud, index, density)}>
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
        <div dir="auto" style={{ maxWidth: "100%", fontSize: density.lieText, fontWeight: 700, lineHeight: 1.12, overflowWrap: "anywhere" }}>{title.text}</div>
        <PickStamp title={title} size={28} />
      </div>
      <Stamp size={28} style={{ padding: "0 10px", borderWidth: 4 }}>{t.doodleBluff.nahStamp}</Stamp>
      <Author title={title} players={players} t={t} />
      <Fooled ids={title.fooledIds} players={players} t={t} />
      <Marker size={34} color={dud ? "var(--opg-ink-secondary)" : undefined} style={{ justifySelf: "end" }}>
        <bdi dir="ltr">+{title.points.toLocaleString("en-US")}</bdi>
      </Marker>
    </FxIn>
  );
}

function HeaderRow({ t }: { t: Dictionary }) {
  return (
    <div style={{ ...ROW_SPAN, padding: "0 22px" }}>
      <div style={QUIET}>{t.doodleBluff.colTitle}</div>
      <div />
      <div style={QUIET}>{t.doodleBluff.colWrittenBy}</div>
      <div style={QUIET}>{t.doodleBluff.colFooled}</div>
      <div style={{ ...QUIET, justifySelf: "end" }}>{t.doodleBluff.colPoints}</div>
    </div>
  );
}

export interface LiesTableProps {
  titles: readonly DoodleFooledTitle[];
  /** How many have landed. */
  shown: number;
  /** The newest row landed on this screen just now. */
  live: boolean;
  players: PlayerSummary[];
  density: RevealDensity;
}

export function LiesTable({ titles, shown, live, players, density }: LiesTableProps) {
  const { t } = useLocale();
  if (shown === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <Marker size={density.headingSize} level={2}>{t.doodleBluff.theLiesLabel}</Marker>
      <div style={gridStyle(density)}>
        <HeaderRow t={t} />
        {titles.slice(0, shown).map((title, index) => (
          <LieTableRow key={title.optionId} title={title} index={index} live={live && index === shown - 1} players={players} density={density} />
        ))}
      </div>
    </div>
  );
}
