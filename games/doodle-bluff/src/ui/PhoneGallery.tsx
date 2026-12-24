// The gallery on a phone: every drawing of the game, two to a row, each a button that saves it as
// a picture (design/PhoneDoodleBluffGallery.dc.html). The viewer's own come first, since those are
// the ones people look for. Same screen in a no-TV room, where it is also the only gallery there is.
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type { KeepsakeSaver, ServerClock } from "@opg/ui";
import { Avatar, DoodleView, KeepsakeLabel, Marker, PRESSABLE_CLASS, useKeepsake } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { DoodleGalleryEntry } from "../state";
import { avatarOf, drawingLabel, nameOf, shownLabel } from "./common";
import { drawingKeepsake } from "./keepsake";

const GRID: CSSProperties = {
  display: "grid",
  // One column once two 140px ones no longer fit: a narrow phone at 200% text.
  gridTemplateColumns: "repeat(auto-fill, minmax(min(140px, 100%), 1fr))",
  gap: 12,
};

const TILE: CSSProperties = {
  minHeight: 44,
  padding: "8px 10px 10px",
  display: "flex",
  flexDirection: "column",
  gap: 6,
  textAlign: "start",
  background: "var(--opg-card)",
  border: "3px solid var(--opg-ink)",
};

const SAVE_ROW: CSSProperties = {
  marginTop: "auto",
  paddingTop: 6,
  borderTop: "2px dashed var(--opg-muted)",
  fontSize: 17,
  fontWeight: 700,
  textAlign: "center",
};

/** The viewer's own drawings first, everyone else's in the room's order. */
export function mineFirst(entries: readonly DoodleGalleryEntry[], me: PlayerId): DoodleGalleryEntry[] {
  return [...entries.filter((entry) => entry.artistId === me), ...entries.filter((entry) => entry.artistId !== me)];
}

interface TileProps {
  entry: DoodleGalleryEntry;
  index: number;
  players: PlayerSummary[];
  clock: ServerClock;
  saver: KeepsakeSaver;
}

function SaveTile({ entry, index, players, clock, saver }: TileProps) {
  const { t, dir } = useLocale();
  const name = nameOf(players, entry.artistId, t.common.someone);
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      onClick={() => saver.save(entry.drawingId, drawingKeepsake({ entry, name, t, dir }), `doodle-bluff-${index + 1}.png`)}
      style={{ ...TILE, borderRadius: index % 2 === 0 ? "var(--opg-radius-m)" : "var(--opg-radius-m-alt)" }}
    >
      <DoodleView doodle={entry.doodle} label={drawingLabel(t, name)} clock={clock} size={180} lineWidth={3} style={{ alignSelf: "center" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Avatar id={avatarOf(players, entry.artistId)} size={26} alt={format(t.doodleBluff.avatarAlt, { name })} />
        <div style={{ minWidth: 0, fontSize: 16, fontWeight: 700, color: "var(--opg-ink-secondary)", overflowWrap: "anywhere" }}>{name}</div>
      </div>
      <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" }}>{entry.title}</div>
      <div style={{ fontSize: 16, color: "var(--opg-ink-secondary)" }}>{shownLabel(t, entry)}</div>
      <div style={SAVE_ROW}>
        <KeepsakeLabel status={saver.statusOf(entry.drawingId)} />
      </div>
    </button>
  );
}

export interface PhoneGalleryProps {
  entries: readonly DoodleGalleryEntry[];
  players: PlayerSummary[];
  me: PlayerId;
  clock: ServerClock;
}

export function PhoneGallery({ entries, players, me, clock }: PhoneGalleryProps) {
  const { t } = useLocale();
  const saver = useKeepsake();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Marker size={26} level={1}>{t.doodleBluff.tapToSave}</Marker>
      <div style={GRID}>
        {mineFirst(entries, me).map((entry, index) => (
          <SaveTile key={entry.drawingId} entry={entry} index={index} players={players} clock={clock} saver={saver} />
        ))}
      </div>
    </div>
  );
}
