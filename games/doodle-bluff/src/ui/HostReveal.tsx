// The drawing reveal, TV or no-TV stage: the drawing replays, then each fake title with who it
// fooled, then the truth, then points. Beat-driven off reveal-timeline.ts, so a reconnect mid-
// reveal lands on the settled state with no replayed cues (plan/0002-game-feel.md).
//
// Two columns, as design/TVDoodleBluffReveal.dc.html draws it: the drawing and the truth in one
// card, the lies in a table beside it, the standings along the bottom once the points are in. A
// phone staging its own reveal stacks the same card over plain lie cards, and scrolls.
import { useMemo } from "react";
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import { anchorAt, Avatar, Card, Icon, Marker, reached, useBeatEntries, useCue, useMoment } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { REVEAL_MS, type DoodleFooledTitle, type DoodleHostView } from "../state";
import { avatarOf, nameOf } from "./common";
import { LiesTable } from "./LiesTable";
import { PickStamp } from "./PickStamp";
import { revealDensity, revealLook } from "./reveal-layout";
import type { RevealDensity, RevealLook } from "./reveal-layout";
import { hostRevealBeats, titlesShown } from "./reveal-timeline";
import { Standings } from "./Standings";
import { TruthCard } from "./TruthCard";

const STAGE: CSSProperties = {
  // See BODY in Host.tsx: no clipping box around tilted cards.
  flex: "1 1 0",
  display: "flex",
  flexDirection: "column",
  gap: 14,
  minHeight: 0,
};

/**
 * On a phone the page scrolls, so the reveal takes the height it needs. Held to the leftover
 * height like the TV's, it would clip the lies below the fold with no way to reach them.
 */
const PHONE_STAGE: CSSProperties = { display: "flex", flexDirection: "column", gap: 14 };

/** The reveal's outer box and its heading size, on a phone or the TV. */
function frameFor(compact: boolean): { style: CSSProperties; heading: number } {
  return compact ? { style: PHONE_STAGE, heading: 28 } : { style: STAGE, heading: 36 };
}

function columnsStyle(look: RevealLook, density: RevealDensity): CSSProperties {
  if (look.compact) return { display: "flex", flexDirection: "column", gap: 16 };
  return {
    display: "grid",
    gridTemplateColumns: `${density.cardWidth}px minmax(0, 1fr)`,
    gap: 40,
    alignItems: "start",
    // Clear of the heading: the card's tape sticks up past its top edge.
    paddingTop: 14,
  };
}

function lieTextStyle(look: RevealLook): CSSProperties {
  return { flex: "1 1 100%", minWidth: 0, fontSize: look.text, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" };
}

function authorName(t: Dictionary, players: PlayerSummary[], title: DoodleFooledTitle): string {
  if (title.authorId === null && title.authorLeft !== true) return t.doodleBluff.houseTitle;
  return nameOf(players, title.authorId, t.common.someone);
}

function FooledAvatars({ ids, players, look, t }: { ids: PlayerId[]; players: PlayerSummary[]; look: RevealLook; t: Dictionary }) {
  if (ids.length === 0) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: look.text, color: "var(--opg-ink-secondary)", fontWeight: 700 }}>
        <Icon name="eye-off" size={look.text} color="var(--opg-ink-secondary)" />
        {t.doodleBluff.fooledNobody}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      {ids.map((id) => (
        <Avatar key={id} id={avatarOf(players, id)} size={look.avatar} alt={format(t.doodleBluff.avatarAlt, { name: nameOf(players, id, t.common.someone) })} />
      ))}
    </div>
  );
}

/** A lie's words, with the artist's stamp under them when it was the favourite. */
function LieTitle({ title, look }: { title: DoodleFooledTitle; look: RevealLook }) {
  return (
    <div style={{ flex: "1 1 100%", minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <div style={lieTextStyle(look)}>{title.text}</div>
      <PickStamp title={title} size={look.text} />
    </div>
  );
}

/** One lie on a phone: its text on top, then who wrote it, who it caught and what it scored. */
function LieRow({ title, players, look, t }: { title: DoodleFooledTitle; players: PlayerSummary[]; look: RevealLook; t: Dictionary }) {
  return (
    <Card variant="M" style={{ boxSizing: "border-box", padding: "6px 16px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <LieTitle title={title} look={look} />
      <div style={{ flexGrow: 1, minWidth: 0, fontSize: look.text, fontWeight: 700, color: "var(--opg-ink-secondary)", overflowWrap: "anywhere" }}>
        {format(t.doodleBluff.writtenBy, { name: authorName(t, players, title) })}
      </div>
      <FooledAvatars ids={title.fooledIds} players={players} look={look} t={t} />
      {title.points > 0 ? (
        <Marker size={look.text} color="var(--opg-marker)">
          <bdi dir="ltr">+{title.points.toLocaleString("en-US")}</bdi>
        </Marker>
      ) : null}
    </Card>
  );
}

/** The phone's lies: one card each, wrapping freely because the page scrolls. */
function LiesColumn({ titles, shown, players, look, t }: { titles: DoodleFooledTitle[]; shown: number; players: PlayerSummary[]; look: RevealLook; t: Dictionary }) {
  const visible = titles.slice(0, shown);
  if (visible.length === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      {visible.map((title) => (
        <LieRow key={title.optionId} title={title} players={players} look={look} t={t} />
      ))}
    </div>
  );
}

interface LiesProps {
  titles: DoodleFooledTitle[];
  shown: number;
  live: boolean;
  players: PlayerSummary[];
  look: RevealLook;
  density: RevealDensity;
}

/** A table on the TV, cards on a phone. */
function Lies({ look, density, live, ...rest }: LiesProps) {
  const { t } = useLocale();
  if (look.compact) return <LiesColumn {...rest} look={look} t={t} />;
  return <LiesTable {...rest} live={live} density={density} />;
}

/** The TV's standings strip. A phone shows its own player's total instead. */
function TvStandings({ shown, view, players }: { shown: boolean; view: DoodleHostView; players: PlayerSummary[] }) {
  if (!shown) return null;
  return <Standings playerIds={view.playerIds} totals={view.totals} players={players} />;
}

export interface HostRevealProps {
  view: DoodleHostView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  /** Set by a phone staging this itself in a no-TV room: phone type sizes, and lies that wrap. */
  compact?: boolean;
}

export function HostReveal({ view, players, deadline, timerStartedAt, clock, compact = false }: HostRevealProps) {
  const { t } = useLocale();
  const reveal = view.reveal;
  const titleCount = reveal?.titles.length ?? 0;
  const beats = useMemo(() => hostRevealBeats(titleCount), [titleCount]);
  const startedAt = anchorAt(timerStartedAt, deadline, REVEAL_MS);
  const moment = useMoment(beats, startedAt, clock);
  const play = useCue();
  const look = revealLook(compact);
  const frame = frameFor(compact);
  const density = revealDensity(titleCount);
  const lies = titlesShown(beats, moment);

  useBeatEntries(beats, moment, (beat) => {
    if (beat.cue !== undefined) play(beat.cue);
  });

  if (reveal === null) return null;

  return (
    <div style={frame.style}>
      <Marker size={frame.heading} level={1}>{t.doodleBluff.letsSeeWhoFooledWho}</Marker>
      <div style={columnsStyle(look, density)}>
        <TruthCard
          reveal={reveal}
          multiplier={view.pointsMultiplier ?? 1}
          players={players}
          look={look}
          density={density}
          shown={reached(moment, beats, "truth")}
          live={moment.live && moment.beatId === "truth"}
          clock={clock}
          startedAt={startedAt}
        />
        <Lies titles={reveal.titles} shown={lies} live={moment.live} players={players} look={look} density={density} />
      </div>
      <TvStandings shown={!compact && reached(moment, beats, "points")} view={view} players={players} />
    </div>
  );
}
