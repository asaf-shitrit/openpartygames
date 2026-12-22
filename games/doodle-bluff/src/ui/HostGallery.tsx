// The end-of-game gallery: every drawing that was made, artist and winning title beside it,
// inking in as a staggered cascade (plan/0003-doodle-bluff.md, "The gallery").
//
// Sizing is the whole job here. The TV stage is a fixed 1080 box that does not scroll, so a
// tile that looks right for a three-player room's six drawings pushes sixteen clean off the
// bottom — whole rows of drawings the room never gets to see. The tile therefore shrinks to the
// number of drawings, in the six-column grid of design/TVDoodleBluffGallery.dc.html.
import type { CSSProperties } from "react";
import type { PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import { Avatar, Card, DoodleView, FxIn, Icon, Marker } from "@opg/ui";
import { format, pickPluralByCount, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { DoodleGalleryEntry } from "../state";
import { avatarOf, drawingLabel, nameOf } from "./common";
import { lineWidthFor } from "./DrawingSheet";

const CASCADE_STEP_MS = 70;
const CASCADE_MAX_MS = 900;

/** Deterministic entry delay for the ink-in cascade, capped so a big gallery doesn't crawl. */
export function cascadeDelayMs(index: number): number {
  return Math.min(index * CASCADE_STEP_MS, CASCADE_MAX_MS);
}

const GRID_GAP = 20;
/** The stage's body width, which the columns share. */
const TV_GRID_WIDTH = 1776;
/** Stage height left for the grid under the TV header and the gallery's own heading, measured
 * on the 1080 stage. Everything below is sized to stay inside it. */
const TV_GRID_HEIGHT = 808;
/** A narrow tile minus its drawing: card padding and border, two row gaps, the artist row and
 * three lines of title, as design/TVDoodleBluffGallery.dc.html draws it, plus a few px of slack. */
const TILE_CHROME = 177;
/** How a drawing did: found by N, or never shown. "Found by 2 players" is wider than a narrow
 * column beside its check, so this is a row gap and two lines. */
const STATUS_HEIGHT = 76;
/** A wide tile (four columns or fewer) holds any title in two lines and its status in one. */
const WIDE_TILE_CHROME = 144;
const WIDE_STATUS_HEIGHT = 42;
const STATUS_LINE_HEIGHT = 1.2;
const TITLE_LINES = 3;
const TITLE_LINE_HEIGHT = 1.18;
const MAX_DOODLE = 320;
/** Under this a drawing stops being a drawing, so the status line goes rather than the picture. */
const MIN_USEFUL_DOODLE = 110;

/** Two rows that fill the stage for a normal game (one drawing each), six narrow columns past that. */
function columnsFor(count: number): number {
  if (count <= 6) return 3;
  return count <= 8 ? 4 : 6;
}

export interface GalleryFit {
  columns: number;
  doodleSize: number;
  /** False past twelve drawings: three rows only fit once the found-by line gives up its row. */
  withStatus: boolean;
}

/** How big each drawing may be for the whole gallery to land inside the stage, and whether
 * there is still a row to spare for the found-by line. A small room gets big drawings and the
 * full card. A game deals ten drawings at most now; sixteen is a room saved when eight players
 * drew two each, and it gets three rows of small ones. */
export function galleryFit(count: number): GalleryFit {
  const columns = columnsFor(count);
  const wide = columns < 6;
  const chrome = wide ? WIDE_TILE_CHROME : TILE_CHROME;
  const status = wide ? WIDE_STATUS_HEIGHT : STATUS_HEIGHT;
  const rows = Math.max(1, Math.ceil(count / columns));
  const perRow = (TV_GRID_HEIGHT - (rows - 1) * GRID_GAP) / rows;
  const withStatus = perRow - chrome - status >= MIN_USEFUL_DOODLE;
  const room = Math.floor(perRow - chrome - (withStatus ? status : 0));
  return { columns, doodleSize: Math.max(1, Math.min(MAX_DOODLE, room)), withStatus };
}

function gridStyle(columns: number): CSSProperties {
  const columnWidth = Math.floor((TV_GRID_WIDTH - (columns - 1) * GRID_GAP) / columns);
  return {
    display: "grid",
    // min(…, 100%) instead of a bare width: on a phone, and at 200% zoom, a column shrinks to
    // the grid's own width instead of forcing a sideways scroll.
    gridTemplateColumns: `repeat(auto-fill, minmax(min(${columnWidth}px, 100%), 1fr))`,
    gap: GRID_GAP,
    alignContent: "start",
  };
}

const TILTS = [-1, 0.8, -0.6, -0.9, 0.5, -0.7];

const TILE: CSSProperties = { boxSizing: "border-box", padding: 10, display: "flex", flexDirection: "column", gap: 6 };

/** A drawing the game never got to is dashed and see-through, and says so in words too. */
function tileStyle(shown: boolean): CSSProperties {
  if (shown) return TILE;
  return { ...TILE, background: "rgba(255, 255, 255, 0.6)", border: "4px dashed var(--opg-muted)" };
}

/** Clamped, not free-flowing: one long title must not grow its whole row and take the row below
 * it off the bottom of the stage. Three lines hold every title the packs ship today. */
const TITLE: CSSProperties = {
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: TITLE_LINES,
  overflow: "hidden",
  fontWeight: 700,
  fontSize: 28,
  lineHeight: TITLE_LINE_HEIGHT,
};

function GalleryTile({
  entry,
  index,
  players,
  clock,
  fit,
  t,
}: {
  entry: DoodleGalleryEntry;
  index: number;
  players: PlayerSummary[];
  clock: ServerClock;
  fit: GalleryFit;
  t: Dictionary;
}) {
  const name = nameOf(players, entry.artistId, t.common.someone);
  return (
    <FxIn live preset="tapeOn" delayMs={cascadeDelayMs(index)}>
      <Card
        variant={index % 2 === 0 ? "M" : "Malt"}
        tilt={TILTS[index % TILTS.length]}
        style={tileStyle(entry.shown)}
      >
        <DoodleView
          doodle={entry.doodle}
          label={drawingLabel(t, name)}
          clock={clock}
          size={fit.doodleSize}
          lineWidth={lineWidthFor(fit.doodleSize)}
          style={{ alignSelf: "center", opacity: entry.shown ? 1 : 0.75 }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Avatar id={avatarOf(players, entry.artistId)} size={30} alt={format(t.doodleBluff.avatarAlt, { name })} />
          {/* Wraps rather than ellipsising: a name at the protocol's limit still fits one line
              at this column width, and at 200% text on a phone it has to be allowed a second. */}
          <div style={{ flexGrow: 1, minWidth: 0, fontWeight: 700, fontSize: 28, overflowWrap: "anywhere" }}>{name}</div>
        </div>
        <div style={TITLE}>{entry.title}</div>
        {fit.withStatus ? <ShownTag entry={entry} t={t} /> : null}
      </Card>
    </FxIn>
  );
}

function ShownTag({ entry, t }: { entry: DoodleGalleryEntry; t: Dictionary }) {
  if (!entry.shown) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 28, fontWeight: 700, lineHeight: STATUS_LINE_HEIGHT, color: "var(--opg-ink-secondary)" }}>
        <Icon name="clock" size={26} />
        {t.doodleBluff.neverShown}
      </div>
    );
  }
  const count = entry.foundByCount ?? 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 28, fontWeight: 700, lineHeight: STATUS_LINE_HEIGHT, color: "var(--opg-ink-secondary)" }}>
      <Icon name="check" size={28} color="var(--opg-marker)" />
      {format(pickPluralByCount(count, t.doodleBluff.foundByPlayers), { count })}
    </div>
  );
}

export interface HostGalleryProps {
  entries: readonly DoodleGalleryEntry[];
  players: PlayerSummary[];
  clock: ServerClock;
}

export function HostGallery({ entries, players, clock }: HostGalleryProps) {
  const { t } = useLocale();
  const fit = galleryFit(entries.length);
  return (
    <div style={{ flexGrow: 1, display: "flex", flexDirection: "column", gap: 20, minHeight: 0 }}>
      <Marker size={40} level={1}>{t.doodleBluff.galleryHeading}</Marker>
      <div style={gridStyle(fit.columns)}>
        {entries.map((entry, index) => (
          <GalleryTile key={entry.drawingId} entry={entry} index={index} players={players} clock={clock} fit={fit} t={t} />
        ))}
      </div>
    </div>
  );
}
