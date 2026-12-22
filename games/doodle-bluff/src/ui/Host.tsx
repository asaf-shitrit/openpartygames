// TV host screens for Doodle Bluff. One body per phase, all data from DoodleHostView.
import { useMemo } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { HostRoomView, PlayerId, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import {
  anchorAt,
  Avatar,
  Card,
  Highlight,
  Icon,
  Marker,
  PhaseEnter,
  reached,
  REPLAY_MS,
  SR_ONLY,
  Timer,
  TvHeader,
  useMoment,
  useMusic,
  useReducedMotion,
} from "@opg/ui";
import { doubledRoundsLeft } from "@opg/sdk";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { TITLE_MS, type DoodleHostView, type DoodlePhase } from "../state";
import { avatarOf, drawingLabel, nameOf } from "./common";
import { DrawingSheet } from "./DrawingSheet";
import { HostGallery } from "./HostGallery";
import { HostReveal } from "./HostReveal";

const TILTS = [-1, 0.8, -0.6, 1.2, -1.2, 0.6];

/**
 * A phase's body. Nothing in here clips: every card is tilted, and a tilted card inside an
 * `overflow: hidden` row loses its corners. Each phase is sized to fit the 1080 stage at eight
 * players instead, and e2e/layout holds it there.
 */
const BODY: CSSProperties = { flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column" };

/** The drawing on the left, what the room is doing about it on the right. */
function split(drawingWidth: number): CSSProperties {
  return {
    flex: "1 1 0",
    minHeight: 0,
    display: "grid",
    gridTemplateColumns: `${drawingWidth}px minmax(0, 1fr)`,
    gap: 56,
    alignItems: "center",
  };
}

interface SectionProps {
  view: DoodleHostView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

/** Everyone but the artist writes and votes. */
function eligibleCount(view: DoodleHostView): number {
  return Math.max(0, view.playerIds.length - 1);
}

// ---------- draw ----------

/** Past this many cards they no longer share one row. */
const DRAW_ONE_ROW = 6;

interface DrawLook {
  heading: number;
  gap: number;
  timer: number;
  avatar: number;
  card: number;
  /** Width of the row, which is what makes seven and eight players split evenly. */
  row: number;
}

function drawLook(playerCount: number): DrawLook {
  if (playerCount > DRAW_ONE_ROW) return { heading: 92, gap: 26, timer: 140, avatar: 64, card: 300, row: 1300 };
  return { heading: 108, gap: 40, timer: 170, avatar: 88, card: 270, row: 1776 };
}

/** Drawings this player was dealt. A view from before `dealtCounts` is from when everyone drew two. */
function dealtTo(view: DoodleHostView, id: PlayerId): number {
  return view.dealtCounts?.[id] ?? 2;
}

/** A bigger room is dealt one drawing each, and the rules line has to say so. */
function drawRules(view: DoodleHostView, t: Dictionary): string {
  return view.playerIds.some((id) => dealtTo(view, id) > 1) ? t.doodleBluff.drawRulesTwo : t.doodleBluff.drawRulesOne;
}

function drawStatus(view: DoodleHostView, id: PlayerId, t: Dictionary): string {
  const total = dealtTo(view, id);
  if (view.drawnIds.includes(id)) return total > 1 ? t.doodleBluff.bothDone : t.doodleBluff.doneShort;
  if (total === 1) return t.doodleBluff.stillDrawing;
  return format(t.doodleBluff.drawingOfTotal, { current: (view.drawnCounts[id] ?? 0) + 1, total });
}

function DrawCard({ id, index, view, players, look }: { id: PlayerId; index: number; view: DoodleHostView; players: PlayerSummary[]; look: DrawLook }) {
  const { t } = useLocale();
  const name = nameOf(players, id, t.common.someone);
  const done = view.drawnIds.includes(id);
  return (
    <Card
      variant={index % 2 === 0 ? "M" : "Malt"}
      tilt={TILTS[index % TILTS.length]}
      style={{ width: look.card, boxSizing: "border-box", padding: "16px 10px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}
    >
      <Avatar id={avatarOf(players, id)} size={look.avatar} alt={format(t.doodleBluff.avatarAlt, { name })} />
      <div style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.1, textAlign: "center", overflowWrap: "anywhere" }}>{name}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 28, lineHeight: 1.1, fontWeight: 700, textAlign: "center", color: done ? "var(--opg-done)" : "var(--opg-ink-secondary)" }}>
        <Icon name={done ? "check" : "pencil"} size={26} color={done ? "var(--opg-done)" : "var(--opg-muted)"} />
        <div>{drawStatus(view, id, t)}</div>
      </div>
    </Card>
  );
}

/** design/TVDoodleBluffDraw.dc.html: the only thing on the TV for the whole draw phase. */
function Draw({ view, players, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  const look = drawLook(view.playerIds.length);
  return (
    <div style={{ ...BODY, alignItems: "center", justifyContent: "center", gap: look.gap }}>
      <Marker size={look.heading} level={1}>
        <Highlight style={{ padding: "0 16px" }}>{t.doodleBluff.everyoneIsDrawing}</Highlight>
      </Marker>
      <div style={{ maxWidth: 1240, fontSize: 36, fontWeight: 700, lineHeight: 1.3, textAlign: "center", textWrap: "balance", color: "var(--opg-ink-secondary)" }}>{drawRules(view, t)}</div>
      <Timer deadline={deadline} clock={clock} size={look.timer} startedAt={timerStartedAt} ticks />
      <div style={{ maxWidth: look.row, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 22 }}>
        {view.playerIds.map((id, index) => (
          <DrawCard key={id} id={id} index={index} view={view} players={players} look={look} />
        ))}
      </div>
    </div>
  );
}

// ---------- title ----------

const INK_BEATS = [
  { id: "inking", atMs: 0 },
  { id: "inked", atMs: REPLAY_MS },
];

/** True while the drawing is still replaying. Reduced motion draws it finished, so never then. */
function useInking(startedAt: number | null, clock: ServerClock): boolean {
  const moment = useMoment(INK_BEATS, startedAt, clock);
  const reduced = useReducedMotion();
  return !reduced && startedAt !== null && !reached(moment, INK_BEATS, "inked");
}

function StillInking({ t }: { t: Dictionary }) {
  return (
    <div style={{ position: "absolute", bottom: 22, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 18px", background: "var(--opg-highlight-soft)", border: "3px solid var(--opg-ink)", borderRadius: "var(--opg-radius-button)", fontSize: 28, fontWeight: 700 }}>
        <Icon name="pencil" size={24} />
        {t.doodleBluff.stillInking}
      </div>
    </div>
  );
}

const WRITER_ROW: CSSProperties = {
  boxSizing: "border-box",
  minHeight: 76,
  padding: "0 22px",
  display: "flex",
  alignItems: "center",
  gap: 18,
  fontWeight: 700,
};

function writerRowStyle(solid: boolean, index: number): CSSProperties {
  return {
    ...WRITER_ROW,
    background: solid ? "var(--opg-card)" : "rgba(255, 255, 255, 0.6)",
    border: solid ? "4px solid var(--opg-ink)" : "4px dashed var(--opg-muted)",
    borderRadius: index % 2 === 0 ? "var(--opg-radius-m)" : "var(--opg-radius-m-alt)",
  };
}

/** A check for a title that is in, words for everything else. */
function WriterStatus({ written, artist, t }: { written: boolean; artist: boolean; t: Dictionary }) {
  if (written) {
    return (
      <div style={{ position: "relative", display: "flex" }}>
        <Icon name="check" size={34} color="var(--opg-done)" />
        <span style={SR_ONLY}>{t.doodleBluff.written}</span>
      </div>
    );
  }
  return <div style={{ fontSize: 28, color: "var(--opg-ink-secondary)" }}>{artist ? t.doodleBluff.drewThisOne : t.doodleBluff.stillWriting}</div>;
}

function WriterRow({ id, index, view, players }: { id: PlayerId; index: number; view: DoodleHostView; players: PlayerSummary[] }) {
  const { t } = useLocale();
  const name = nameOf(players, id, t.common.someone);
  const artist = id === view.artistId;
  const written = view.writtenIds.includes(id);
  return (
    <div style={writerRowStyle(written, index)}>
      <Avatar id={avatarOf(players, id)} size={50} alt={format(t.doodleBluff.avatarAlt, { name })} />
      <div style={{ flexGrow: 1, minWidth: 0, fontSize: 32, lineHeight: 1.1, overflowWrap: "anywhere", color: artist ? "var(--opg-marker-text)" : undefined }}>{name}</div>
      <WriterStatus written={written} artist={artist} t={t} />
    </div>
  );
}

/** Writers in roster order with the artist last, as the design lists them. */
function writerOrder(view: DoodleHostView): PlayerId[] {
  const { artistId } = view;
  const writers = view.playerIds.filter((id) => id !== artistId);
  return artistId !== null && view.playerIds.includes(artistId) ? [...writers, artistId] : writers;
}

function WhosWritten({ view, players, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Marker size={60} level={1}>{t.doodleBluff.whosWritten}</Marker>
          <div style={{ fontSize: 32, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>
            {format(t.doodleBluff.writtenOfEligible, { written: view.writtenIds.length, eligible: eligibleCount(view) })}
          </div>
        </div>
        <Timer deadline={deadline} clock={clock} size={140} startedAt={timerStartedAt} ticks />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {writerOrder(view).map((id, index) => (
          <WriterRow key={id} id={id} index={index} view={view} players={players} />
        ))}
      </div>
    </div>
  );
}

function Title(props: SectionProps) {
  const { view, players, deadline, timerStartedAt, clock } = props;
  const { t } = useLocale();
  const startedAt = anchorAt(timerStartedAt, deadline, TITLE_MS);
  const replay = useMemo(() => (startedAt === null ? undefined : { startedAt }), [startedAt]);
  const inking = useInking(startedAt, clock);
  return (
    <div style={{ ...BODY, ...split(860) }}>
      <DrawingSheet doodle={view.doodle} label={drawingLabel(t, nameOf(players, view.artistId, t.common.someone))} clock={clock} replay={replay} size={800} width={860} height={856} tilt={-0.6} taped>
        {inking ? <StillInking t={t} /> : null}
      </DrawingSheet>
      <WhosWritten {...props} />
    </div>
  );
}

// ---------- vote ----------

/** Past this many titles the cards give up height so all eight stay on the stage. */
const ROOMY_BALLOT = 6;

function VoteHeading({ view, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
      <Marker size={64} level={1}>{t.doodleBluff.whichIsReal}</Marker>
      <div style={{ flexGrow: 1, fontSize: 34, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>{t.doodleBluff.voteOnYourPhone}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 32, fontWeight: 700 }}>
        <Icon name="check" size={32} color="var(--opg-done)" />
        {format(t.doodleBluff.votedOfTotal, { voted: view.votedIds.length, total: eligibleCount(view) })}
      </div>
      <Timer deadline={deadline} clock={clock} size={136} startedAt={timerStartedAt} ticks />
    </div>
  );
}

function VoteOption({ text, index, dense }: { text: string; index: number; dense: boolean }) {
  const tilt = TILTS[index % TILTS.length] ?? 0;
  return (
    <Card
      variant={index % 2 === 0 ? "M" : "Malt"}
      tilt={dense ? tilt / 2 : tilt}
      style={{
        boxSizing: "border-box",
        minHeight: dense ? 74 : 100,
        padding: dense ? "8px 26px" : "18px 28px",
        display: "flex",
        alignItems: "center",
        fontSize: dense ? 34 : 38,
        fontWeight: 700,
        lineHeight: 1.15,
        overflowWrap: "anywhere",
      }}
    >
      {text}
    </Card>
  );
}

function Vote(props: SectionProps) {
  const { view, players, clock } = props;
  const { t } = useLocale();
  useMusic("tension");
  const options = view.options ?? [];
  const dense = options.length > ROOMY_BALLOT;
  return (
    <div style={{ ...BODY, gap: 12 }}>
      <VoteHeading {...props} />
      <div style={split(620)}>
        <DrawingSheet doodle={view.doodle} label={drawingLabel(t, nameOf(players, view.artistId, t.common.someone))} clock={clock} size={566} width={620} height={700} tilt={-0.8} taped />
        <div style={{ display: "flex", flexDirection: "column", gap: dense ? 14 : 18, minWidth: 0 }}>
          {options.map((option, index) => (
            <VoteOption key={option.id} text={option.text} index={index} dense={dense} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- reveal / gallery ----------

function Reveal(props: SectionProps) {
  return <HostReveal view={props.view} players={props.players} deadline={props.deadline} timerStartedAt={props.timerStartedAt} clock={props.clock} />;
}

function Gallery({ view, players, clock }: SectionProps) {
  return <HostGallery entries={view.gallery ?? []} players={players} clock={clock} />;
}

type PhaseComponent = (props: SectionProps) => ReactNode;

const PHASES = { draw: Draw, title: Title, vote: Vote, reveal: Reveal, gallery: Gallery } satisfies Record<DoodlePhase, PhaseComponent>;

function PhaseBody(props: SectionProps): ReactNode {
  const Phase = PHASES[props.view.phase];
  return <Phase {...props} />;
}

function progressFor(t: Dictionary, view: DoodleHostView): string {
  if (view.phase === "draw") return t.doodleBluff.progressDraw;
  if (view.phase === "gallery") return t.doodleBluff.progressGallery;
  const template = view.phase === "reveal" ? t.doodleBluff.progressReveal : t.doodleBluff.progressRound;
  return format(template, { round: view.roundNumber, count: view.roundCount });
}

export interface HostProps {
  view: DoodleHostView;
  room: HostRoomView;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

export function Host({ view, room, deadline, timerStartedAt, clock }: HostProps) {
  const { t } = useLocale();
  return (
    <div style={{ height: "100%", padding: "44px 72px 40px", display: "flex", flexDirection: "column", gap: 28, overflow: "hidden" }}>
      <TvHeader
        variant="game"
        gameName={t.doodleBluff.title}
        progress={progressFor(t, view)}
        roomCode={room.code}
        finalRoundsLeft={doubledRoundsLeft(view.pointsMultiplier, { number: view.roundNumber, count: view.roundCount })}
      />
      <PhaseEnter phaseKey={`${view.roundNumber}:${view.phase}`}>
        <PhaseBody view={view} players={room.players} deadline={deadline} timerStartedAt={timerStartedAt} clock={clock} />
      </PhaseEnter>
    </div>
  );
}
