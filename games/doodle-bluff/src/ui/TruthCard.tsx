// The reveal's truth card (design/TVDoodleBluffReveal.dc.html). It is on stage from the first
// frame: while the lies land it holds the drawing alone, big, and on the truth beat the same card
// fills with the real title, REAL, who drew it and who found it. A phone staging its own reveal
// in a no-TV room gets the same card, stacked, at phone sizes.
import { useMemo } from "react";
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import { Avatar, Card, DoodleView, Icon, Marker, SlamStamp, Tape } from "@opg/ui";
import { format, joinNamesAnd, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { POINTS_PER_FOUND, POINTS_TRUTH, type DoodleReveal } from "../state";
import { avatarOf, drawingLabel, nameOf } from "./common";
import { lineWidthFor } from "./DrawingSheet";
import { showsFinderTags, titleSize } from "./reveal-layout";
import type { RevealDensity, RevealLook } from "./reveal-layout";

const POINTS_LOCALE = "en-US";

interface PartProps {
  reveal: DoodleReveal;
  players: PlayerSummary[];
  look: RevealLook;
  /** What every award is multiplied by this round: 2 in the final one. */
  multiplier: number;
  t: Dictionary;
}

function Drawing({ reveal, players, clock, startedAt, size, framed }: Omit<PartProps, "look" | "multiplier" | "t"> & { clock: ServerClock; startedAt: number | null; size: number; framed: boolean }) {
  const { t } = useLocale();
  // No anchor means no storyboard to follow: a replay that started at 0 is long over.
  const replay = useMemo(() => ({ startedAt: startedAt ?? 0 }), [startedAt]);
  const frame: CSSProperties = framed
    ? { background: "var(--opg-paper)", border: "3px solid var(--opg-ink)", borderRadius: "var(--opg-radius-button)", flexShrink: 0 }
    : { alignSelf: "center" };
  return (
    <DoodleView
      doodle={reveal.doodle}
      label={drawingLabel(t, nameOf(players, reveal.artistId, t.common.someone))}
      clock={clock}
      replay={replay}
      size={size}
      lineWidth={lineWidthFor(size)}
      style={{ boxSizing: "border-box", ...frame }}
    />
  );
}

/** The kit's Highlight is one strip behind one line; a title wraps, and every line gets its own. */
const MARKED: CSSProperties = {
  padding: "0 10px",
  background: "linear-gradient(transparent 42%, var(--opg-highlight) 42%, var(--opg-highlight) 94%, transparent 94%)",
  borderRadius: 8,
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
};

/** The heading, the real title and its REAL stamp. */
function RealTitle({ reveal, look, live, t }: Omit<PartProps, "players" | "multiplier"> & { live: boolean }) {
  const size = look.compact ? look.truth : titleSize(reveal.prompt);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
      <h2 style={{ margin: 0, fontSize: look.text, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--opg-ink-secondary)" }}>
        {t.doodleBluff.theRealTitle}
      </h2>
      <div dir="auto" style={{ minWidth: 0, fontSize: size, fontWeight: 700, lineHeight: 1.16, overflowWrap: "anywhere" }}>
        <span style={MARKED}>{reveal.prompt}</span>
      </div>
      <SlamStamp live={live} shake="none" size={look.compact ? 24 : 32}>{t.doodleBluff.realStamp}</SlamStamp>
    </div>
  );
}

function DrawnBy({ reveal, players, look, t }: PartProps) {
  const name = nameOf(players, reveal.artistId, t.common.someone);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, paddingTop: 12, borderTop: "3px solid var(--opg-grid)" }}>
      <Avatar id={avatarOf(players, reveal.artistId)} size={look.compact ? 40 : 54} alt={format(t.doodleBluff.avatarAlt, { name })} />
      <div style={{ flex: "1 1 100px", minWidth: 0, fontSize: look.text, fontWeight: 700, overflowWrap: "anywhere" }}>{format(t.doodleBluff.drawnBy, { name })}</div>
      {reveal.artistPoints > 0 ? (
        <Marker size={look.compact ? 26 : 38} color="var(--opg-marker)">
          <bdi dir="ltr">+{reveal.artistPoints.toLocaleString(POINTS_LOCALE)}</bdi>
        </Marker>
      ) : null}
    </div>
  );
}

function FinderTag({ id, players, look, t }: { id: PlayerId; players: PlayerSummary[]; look: RevealLook; t: Dictionary }) {
  const name = nameOf(players, id, t.common.someone);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
      <Avatar id={avatarOf(players, id)} size={look.avatar} alt={format(t.doodleBluff.avatarAlt, { name })} />
      <div style={{ fontSize: look.text, fontWeight: 700, minWidth: 0, overflowWrap: "anywhere" }}>{name}</div>
    </div>
  );
}

function FinderNames({ reveal, players, look, t }: PartProps) {
  if (!showsFinderTags(reveal.foundByIds.length)) {
    const names = reveal.foundByIds.map((id) => nameOf(players, id, t.common.someone));
    return <div style={{ fontSize: look.text, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" }}>{joinNamesAnd(t.common, names)}</div>;
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: 22, rowGap: 6 }}>
      {reveal.foundByIds.map((id) => (
        <FinderTag key={id} id={id} players={players} look={look} t={t} />
      ))}
    </div>
  );
}

function FoundBy(props: PartProps) {
  const { reveal, look, multiplier, t } = props;
  if (reveal.foundByIds.length === 0) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: look.text, color: "var(--opg-ink-secondary)", fontWeight: 700 }}>
        <Icon name="eye-off" size={look.text} color="var(--opg-ink-secondary)" />
        {t.doodleBluff.nobodyFoundItTricky}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 16 }}>
        <div style={{ fontSize: look.text, fontWeight: 700 }}>{t.doodleBluff.foundByLabel}</div>
        <Marker size={look.compact ? 20 : 30} color="var(--opg-marker)">
          {format(t.doodleBluff.pointsEach, { points: (POINTS_TRUTH * multiplier).toLocaleString(POINTS_LOCALE) })}
        </Marker>
      </div>
      <FinderNames {...props} />
    </div>
  );
}

function PointsRule({ multiplier, t }: { multiplier: number; t: Dictionary }) {
  return (
    <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.25, color: "var(--opg-ink-secondary)" }}>
      {format(t.doodleBluff.artistPointsRule, { points: (POINTS_PER_FOUND * multiplier).toLocaleString(POINTS_LOCALE) })}
    </div>
  );
}

export interface TruthCardProps {
  reveal: DoodleReveal;
  multiplier: number;
  players: PlayerSummary[];
  look: RevealLook;
  density: RevealDensity;
  /** The truth beat has landed. */
  shown: boolean;
  /** It landed just now, on this screen: the stamp slams instead of simply being there. */
  live: boolean;
  clock: ServerClock;
  startedAt: number | null;
}

type CardBodyProps = TruthCardProps & { t: Dictionary };

/** The TV: the drawing alone, then a thumbnail with the title beside it. */
function TvBody({ density, shown, live, clock, startedAt, ...parts }: CardBodyProps) {
  const art = { reveal: parts.reveal, players: parts.players, clock, startedAt };
  if (!shown) return <Drawing {...art} size={density.drawing} framed={false} />;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <Drawing {...art} size={density.thumb} framed />
        <RealTitle reveal={parts.reveal} look={parts.look} live={live} t={parts.t} />
      </div>
      <DrawnBy {...parts} />
      {density.explains ? <PointsRule multiplier={parts.multiplier} t={parts.t} /> : null}
      <FoundBy {...parts} />
    </>
  );
}

/** A phone: the drawing keeps its size and the rest lands under it. */
function PhoneBody({ shown, live, clock, startedAt, density: _density, ...parts }: CardBodyProps) {
  return (
    <>
      <Drawing reveal={parts.reveal} players={parts.players} clock={clock} startedAt={startedAt} size={parts.look.doodle} framed={false} />
      {shown ? (
        <>
          <RealTitle reveal={parts.reveal} look={parts.look} live={live} t={parts.t} />
          <DrawnBy {...parts} />
          <FoundBy {...parts} />
        </>
      ) : null}
    </>
  );
}

const CARD: CSSProperties = { boxSizing: "border-box", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 };

export function TruthCard(props: TruthCardProps) {
  const { t } = useLocale();
  if (props.look.compact) {
    // Not tilted: this card fills its column, and a tilt would push its corners past the screen.
    return (
      <Card style={{ ...CARD, padding: "18px 18px 16px" }}>
        <PhoneBody {...props} t={t} />
      </Card>
    );
  }
  return (
    <Card tilt={-1} style={{ ...CARD, padding: "30px 30px 22px" }}>
      <Tape left={170} width={190} height={46} />
      <TvBody {...props} t={t} />
    </Card>
  );
}
