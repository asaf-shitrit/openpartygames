// TV Host screens for Imposter. One body per phase, all data from ImposterHostView.
import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import type { HostRoomView, PlayerId, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import {
  Avatar,
  Card,
  Icon,
  Marker,
  PhaseEnter,
  StickyNote,
  Tape,
  Timer,
  TvHeader,
  playFx,
  useArrivals,
  useCue,
  useMusic,
  useReducedMotion,
} from "@opg/ui";
import { doubledRoundsLeft } from "@opg/sdk";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { ImposterHostView, ImposterPhase } from "../state";
import { HostLastChance } from "./HostLastChance";
import { HostResult } from "./HostResult";
import { HostReveal } from "./HostReveal";

function findPlayer(
  players: PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (!id) return null;
  return players.find((player) => player.id === id) ?? null;
}

function nameOf(t: Dictionary, players: PlayerSummary[], id: PlayerId | null): string {
  return findPlayer(players, id)?.name ?? t.common.someone;
}

function avatarOf(players: PlayerSummary[], id: PlayerId | null) {
  return findPlayer(players, id)?.avatar ?? null;
}

function avatarLabel(t: Dictionary, players: PlayerSummary[], id: PlayerId | null): string {
  return format(t.imposter.avatarAlt, { name: nameOf(t, players, id) });
}

const TILTS = [-1.5, 1, -1, 1.5, -1, 2];
const BODY: CSSProperties = {
  flexGrow: 1,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
};
const SECONDARY: CSSProperties = {
  fontWeight: 700,
  color: "var(--opg-ink-secondary)",
};

interface SectionProps {
  view: ImposterHostView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

// ---------- word-check ----------

function WordCheckHeading({ deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 48,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Marker size={112} level={1}>{t.imposter.wordCheck.heading}</Marker>
        <div
          style={{
            maxWidth: 1300,
            fontSize: 42,
            fontWeight: 700,
            lineHeight: 1.25,
          }}
        >
          {t.imposter.wordCheck.explainer}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div style={{ fontSize: 30, ...SECONDARY }}>{t.imposter.wordCheck.cluesStartIn}</div>
        <Timer
          deadline={deadline}
          clock={clock}
          size={170}
          startedAt={timerStartedAt}
          ticks
        />
      </div>
    </div>
  );
}

function ClueOrderCard({ view, players }: SectionProps) {
  const { t } = useLocale();
  const order = view.clueOrder.length > 0 ? view.clueOrder : view.playerIds;
  return (
    <Card
      variant="L"
      tilt={-0.5}
      style={{
        padding: "36px 44px 40px",
        display: "flex",
        flexDirection: "column",
        gap: 24,
      }}
    >
      <Tape left={820} top={-24} width={200} height={46} rotate={-3} />
      <Marker size={56} level={2}>{t.imposter.clues.orderLabel}</Marker>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.max(order.length, 1)}, minmax(0, 1fr))`,
          gap: 24,
        }}
      >
        {order.map((id, index) => (
          <div
            key={id}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div
              style={{
                width: 60,
                height: 60,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "4px solid var(--opg-ink)",
                borderRadius: "50% 45% 52% 48% / 48% 52% 45% 50%",
                fontSize: 32,
                fontWeight: 700,
              }}
            >
              {index + 1}
            </div>
            <Avatar
              id={avatarOf(players, id)}
              size={150}
              alt={avatarLabel(t, players, id)}
            />
            <div style={{ fontSize: 38, fontWeight: 700, lineHeight: 1.1 }}>
              {nameOf(t, players, id)}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function WordCheck(props: SectionProps) {
  return (
    <div style={{ ...BODY, gap: 64 }}>
      <WordCheckHeading {...props} />
      <ClueOrderCard {...props} />
    </div>
  );
}

// ---------- clues ----------

/** Plays whoosh and slides the speaker card in when the current speaker changes live. */
function useSpeakerChangeCue(
  speakerId: PlayerId | null,
  cardRef: RefObject<HTMLElement | null>,
): void {
  const play = useCue();
  const reduced = useReducedMotion();
  const mountedRef = useRef(false);
  const previousRef = useRef<PlayerId | null>(null);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      previousRef.current = speakerId;
      return;
    }
    if (previousRef.current === speakerId) return;
    previousRef.current = speakerId;
    play("whoosh");
    playFx(cardRef.current, "slideIn", reduced);
  }, [speakerId, play, reduced, cardRef]);
}

/** Position of the current speaker in the clue order, 1-based; 0 when nobody is speaking. */
function speakerTurnNumber(view: ImposterHostView): number {
  const speaker = view.currentSpeakerId;
  if (speaker === null) return 0;
  const index = view.clueOrder.indexOf(speaker);
  return index === -1 ? 0 : index + 1;
}

/** Replaces the countdown ring in the clue phase: there is no deadline any more, so this
 * slot shows whose turn it is in the order instead of time left. */
function TurnStamp({ view }: { view: ImposterHostView }) {
  const { t } = useLocale();
  return (
    <div
      style={{
        width: 170,
        height: 170,
        borderRadius: "50%",
        border: "4px solid var(--opg-ink)",
        background: "var(--opg-highlight-soft)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
      }}
    >
      <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1 }}>
        {speakerTurnNumber(view)}
      </div>
      <div style={{ fontSize: 28, fontWeight: 700 }}>
        {format(t.imposter.clues.turnOf, { count: view.clueOrder.length })}
      </div>
    </div>
  );
}

function SpeakerCard({ view, players }: SectionProps) {
  const { t } = useLocale();
  const speaker = nameOf(t, players, view.currentSpeakerId);
  const cardRef = useRef<HTMLDivElement>(null);
  useSpeakerChangeCue(view.currentSpeakerId, cardRef);
  return (
    <div ref={cardRef}>
      <Card
        variant="L"
        tilt={-1}
        style={{
          marginTop: 14,
          padding: "48px 56px 52px",
          display: "flex",
          flexDirection: "column",
          gap: 22,
        }}
      >
        <Tape left={400} top={-24} width={200} height={46} rotate={-3} />
        <div style={{ display: "flex", alignItems: "center", gap: 72 }}>
          <Avatar
            id={avatarOf(players, view.currentSpeakerId)}
            size={260}
            alt={avatarLabel(t, players, view.currentSpeakerId)}
          />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
            }}
          >
            <TurnStamp view={view} />
            <div style={{ fontSize: 30, ...SECONDARY }}>{t.imposter.clues.turnLabel}</div>
          </div>
        </div>
        <Marker size={104} level={1}>{format(t.imposter.clues.speakerTurn, { name: speaker })}</Marker>
        <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.2 }}>
          {t.imposter.clues.sayClueOutLoud}
        </div>
      </Card>
    </div>
  );
}

/** Beyond six players the full-size clue order list no longer fits under the 1080px TV
 * ceiling (measured: an eighth row and its badges ran 13-14px past the bottom edge). Compact
 * mirrors the ratio of the full sizes rather than inventing new ones, so it reads as the same
 * list, just denser -- and every size it lands on stays at or above the 28px TV floor. */
const CLUE_ORDER_COMPACT_THRESHOLD = 6;
const CLUE_ROW_HEIGHT = 88;
const CLUE_ROW_HEIGHT_SPEAKING = 96;
const CLUE_ROW_HEIGHT_COMPACT = 62;
const CLUE_ROW_HEIGHT_SPEAKING_COMPACT = 70;
const CLUE_AVATAR_SIZE = 68;
const CLUE_AVATAR_SIZE_COMPACT = 48;
const CLUE_MARK_CIRCLE_SIZE = 48;
const CLUE_MARK_CIRCLE_SIZE_COMPACT = 38;
const CLUE_NAME_SIZE = 38;
const CLUE_NAME_SIZE_COMPACT = 29;
const CLUE_STATUS_SIZE = 30;
const CLUE_STATUS_SIZE_COMPACT = 28;
const CLUE_SPEAKING_MARKER_SIZE = 34;
const CLUE_SPEAKING_MARKER_SIZE_COMPACT = 28;
const CLUE_MARK_ICON_SIZE = 40;
const CLUE_MARK_ICON_SIZE_COMPACT = 30;
const CLUE_ORDER_HEADING_SIZE = 56;
const CLUE_ORDER_HEADING_SIZE_COMPACT = 42;
const CLUE_ORDER_GAP = 16;
const CLUE_ORDER_GAP_COMPACT = 10;
const CLUE_ORDER_PADDING = "36px 40px 40px";
const CLUE_ORDER_PADDING_COMPACT = "26px 32px 28px";

type ClueRowState = "done" | "skipped" | "speaking" | "up-next" | "waiting";

function clueRowState(
  list: ImposterHostView,
  id: PlayerId,
  speakerId: PlayerId | null,
  nextId: PlayerId | null,
): ClueRowState {
  if (id === speakerId) return "speaking";
  if (list.doneSpeakerIds.includes(id)) return "done";
  if ((list.skippedSpeakerIds ?? []).includes(id)) return "skipped";
  return id === nextId ? "up-next" : "waiting";
}

function ClueMark({
  state,
  index,
  compact,
}: {
  state: ClueRowState;
  index: number;
  compact: boolean;
}) {
  const iconSize = compact ? CLUE_MARK_ICON_SIZE_COMPACT : CLUE_MARK_ICON_SIZE;
  if (state === "done") return <Icon name="check" size={iconSize} color="var(--opg-marker)" />;
  if (state === "skipped") return <Icon name="skip" size={iconSize} color="var(--opg-muted)" />;
  if (state === "speaking")
    return <Icon name="arrow-right" size={iconSize + 2} color="var(--opg-marker)" />;
  const circle = compact ? CLUE_MARK_CIRCLE_SIZE_COMPACT : CLUE_MARK_CIRCLE_SIZE;
  return (
    <div
      style={{
        width: circle,
        height: circle,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: "3px solid var(--opg-ink)",
        borderRadius: "50% 45% 52% 48% / 48% 52% 45% 50%",
        fontSize: 28,
        fontWeight: 700,
      }}
    >
      {index + 1}
    </div>
  );
}

function ClueStatus({
  state,
  compact,
}: {
  state: ClueRowState;
  compact: boolean;
}) {
  const { t } = useLocale();
  const statusSize = compact ? CLUE_STATUS_SIZE_COMPACT : CLUE_STATUS_SIZE;
  if (state === "done")
    return <div style={{ fontSize: statusSize, ...SECONDARY }}>{t.imposter.clues.done}</div>;
  if (state === "skipped")
    return <div style={{ fontSize: statusSize, ...SECONDARY }}>{t.imposter.clues.skipped}</div>;
  if (state === "speaking")
    return (
      <Marker
        size={compact ? CLUE_SPEAKING_MARKER_SIZE_COMPACT : CLUE_SPEAKING_MARKER_SIZE}
        color="var(--opg-marker)"
        style={{ lineHeight: 1 }}
      >
        {t.imposter.clues.speaking}
      </Marker>
    );
  if (state === "up-next")
    return <div style={{ fontSize: statusSize, ...SECONDARY }}>{t.imposter.clues.upNext}</div>;
  return null;
}

/** The row's own height: full size or compact, and taller still while its player is speaking. */
function clueRowHeight(speaking: boolean, compact: boolean): number {
  if (speaking) return compact ? CLUE_ROW_HEIGHT_SPEAKING_COMPACT : CLUE_ROW_HEIGHT_SPEAKING;
  return compact ? CLUE_ROW_HEIGHT_COMPACT : CLUE_ROW_HEIGHT;
}

function clueRowStyle(speaking: boolean, compact: boolean): CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    gap: compact ? 14 : 18,
    height: clueRowHeight(speaking, compact),
    padding: compact ? "0 14px" : "0 18px",
    background: speaking ? "var(--opg-highlight-soft)" : undefined,
    border: speaking ? "4px solid var(--opg-ink)" : undefined,
    borderRadius: speaking ? "var(--opg-radius-button)" : undefined,
  };
}

function ClueRow({
  id,
  index,
  list,
  players,
  speakerId,
  nextId,
  compact,
}: {
  id: PlayerId;
  index: number;
  list: ImposterHostView;
  players: PlayerSummary[];
  speakerId: PlayerId | null;
  nextId: PlayerId | null;
  compact: boolean;
}) {
  const { t } = useLocale();
  const state = clueRowState(list, id, speakerId, nextId);
  const speaking = state === "speaking";
  const skipped = state === "skipped";
  const markSlot = compact ? CLUE_MARK_CIRCLE_SIZE_COMPACT : CLUE_MARK_CIRCLE_SIZE;
  return (
    <div style={clueRowStyle(speaking, compact)}>
      <div
        style={{
          width: markSlot,
          height: markSlot,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ClueMark state={state} index={index} compact={compact} />
      </div>
      <Avatar
        id={avatarOf(players, id)}
        size={compact ? CLUE_AVATAR_SIZE_COMPACT : CLUE_AVATAR_SIZE}
        alt={avatarLabel(t, players, id)}
        style={skipped ? { opacity: 0.55 } : undefined}
      />
      <div
        style={{
          flexGrow: 1,
          fontSize: compact ? CLUE_NAME_SIZE_COMPACT : CLUE_NAME_SIZE,
          fontWeight: 700,
          color: skipped ? "var(--opg-ink-secondary)" : undefined,
        }}
      >
        {nameOf(t, players, id)}
      </div>
      <ClueStatus state={state} compact={compact} />
    </div>
  );
}

/** Which lap the ticks below it belong to; nothing when the word has just the one. */
function LapPill({ view }: { view: ImposterHostView }) {
  const { t } = useLocale();
  if (view.clueLap === null) return null;
  return (
    <div
      style={{
        padding: "6px 20px",
        background: "var(--opg-highlight-soft)",
        border: "3px solid var(--opg-ink)",
        borderRadius: 999,
        fontSize: 30,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {format(t.imposter.clues.lapOf, view.clueLap)}
    </div>
  );
}

function ClueOrderList({ view, players }: SectionProps) {
  const { t } = useLocale();
  const speakerId = view.currentSpeakerId;
  const index = speakerId ? view.clueOrder.indexOf(speakerId) : -1;
  const nextId = index >= 0 ? (view.clueOrder[index + 1] ?? null) : null;
  const compact = view.clueOrder.length > CLUE_ORDER_COMPACT_THRESHOLD;
  return (
    <Card
      variant="Malt"
      style={{
        padding: compact ? CLUE_ORDER_PADDING_COMPACT : CLUE_ORDER_PADDING,
        display: "flex",
        flexDirection: "column",
        gap: compact ? CLUE_ORDER_GAP_COMPACT : CLUE_ORDER_GAP,
      }}
    >
      <div
        style={{
          marginBottom: 4,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <Marker
          size={compact ? CLUE_ORDER_HEADING_SIZE_COMPACT : CLUE_ORDER_HEADING_SIZE}
          level={2}
        >
          {t.imposter.clues.orderLabel}
        </Marker>
        <LapPill view={view} />
      </div>
      {view.clueOrder.map((id, rowIndex) => (
        <ClueRow
          key={id}
          id={id}
          index={rowIndex}
          list={view}
          players={players}
          speakerId={speakerId}
          nextId={nextId}
          compact={compact}
        />
      ))}
    </Card>
  );
}

function Clues(props: SectionProps) {
  const { t } = useLocale();
  return (
    <div
      style={{
        flexGrow: 1,
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) 680px",
        gap: 64,
        alignItems: "center",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
        <SpeakerCard {...props} />
        <StickyNote
          tilt={-1.5}
          style={{
            alignSelf: "flex-start",
            padding: "22px 32px",
            fontSize: 38,
            fontWeight: 700,
            lineHeight: 1.25,
          }}
        >
          {t.imposter.clues.listenClosely}
        </StickyNote>
      </div>
      <ClueOrderList {...props} />
    </div>
  );
}

// ---------- discuss ----------

function vipName(t: Dictionary, players: PlayerSummary[]): string {
  return players.find((player) => player.isVip)?.name ?? t.common.someone;
}

function DiscussHeading({ deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 48,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Marker size={108} level={1}>{t.imposter.discuss.heading}</Marker>
        <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.2 }}>
          {t.imposter.discuss.question}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <div style={{ fontSize: 30, ...SECONDARY }}>{t.imposter.discuss.voteOpensIn}</div>
        {/* No ticks: the table is arguing, and this is only when the talk is cut off. */}
        <Timer deadline={deadline} clock={clock} size={170} startedAt={timerStartedAt} />
      </div>
    </div>
  );
}

/** Everyone still in the game, big enough to point at. */
function TableCard({ view, players }: SectionProps) {
  const { t } = useLocale();
  return (
    <Card variant="L" tilt={-0.5} style={{ padding: "48px 44px" }}>
      <Tape left={820} top={-24} width={200} height={46} rotate={-3} />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.max(view.playerIds.length, 1)}, minmax(0, 1fr))`,
          gap: 24,
        }}
      >
        {view.playerIds.map((id) => (
          <div
            key={id}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}
          >
            <Avatar id={avatarOf(players, id)} size={170} alt={avatarLabel(t, players, id)} />
            <div style={{ fontSize: 38, fontWeight: 700, lineHeight: 1.1, textAlign: "center" }}>
              {nameOf(t, players, id)}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Discuss(props: SectionProps) {
  const { t } = useLocale();
  return (
    <div style={{ ...BODY, gap: 56 }}>
      <DiscussHeading {...props} />
      <TableCard {...props} />
      <StickyNote
        tilt={-1.5}
        style={{
          alignSelf: "flex-start",
          padding: "22px 32px",
          fontSize: 38,
          fontWeight: 700,
          lineHeight: 1.25,
        }}
      >
        {format(t.imposter.discuss.vipOpens, { name: vipName(t, props.players) })}
      </StickyNote>
    </div>
  );
}

// ---------- vote ----------

function VoteHeading({ view, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  const total = view.playerIds.length;
  const voted = view.playerIds.filter((id) =>
    view.votedIds.includes(id),
  ).length;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 48,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Marker size={108} level={1}>{t.imposter.vote.heading}</Marker>
        <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.2 }}>
          {t.imposter.vote.question}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Timer
          deadline={deadline}
          clock={clock}
          size={170}
          startedAt={timerStartedAt}
          ticks
        />
        <div style={{ fontSize: 36, fontWeight: 700 }}>
          {format(t.imposter.vote.votedOfTotal, { voted, total })}
        </div>
      </div>
    </div>
  );
}

function VoteStatus({ hasVoted }: { hasVoted: boolean }) {
  const { t } = useLocale();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        height: 44,
        fontSize: 30,
        fontWeight: 700,
        color: hasVoted ? undefined : "var(--opg-ink-secondary)",
      }}
    >
      <Icon
        name={hasVoted ? "check" : "pencil"}
        size={hasVoted ? 36 : 34}
        color={hasVoted ? "var(--opg-marker)" : "var(--opg-muted)"}
      />
      <div>{hasVoted ? t.imposter.vote.voted : t.imposter.vote.thinking}</div>
    </div>
  );
}

function VoteTile({
  id,
  index,
  hasVoted,
  justArrived,
  players,
}: {
  id: PlayerId;
  index: number;
  hasVoted: boolean;
  justArrived: boolean;
  players: PlayerSummary[];
}) {
  const { t } = useLocale();
  const cardRef = useRef<HTMLDivElement>(null);
  const play = useCue();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!justArrived) return;
    play("pop");
    playFx(cardRef.current, "pop", reduced);
  }, [justArrived, play, reduced]);
  return (
    <div ref={cardRef}>
      <Card
        variant={index % 2 === 0 ? "M" : "Malt"}
        tilt={TILTS[index % TILTS.length]}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          padding: "26px 12px 24px",
          border: hasVoted
            ? "4px solid var(--opg-ink)"
            : "4px dashed var(--opg-muted)",
        }}
      >
        <Avatar
          id={avatarOf(players, id)}
          size={150}
          alt={avatarLabel(t, players, id)}
        />
        <div style={{ fontSize: 38, fontWeight: 700, lineHeight: 1.1 }}>
          {nameOf(t, players, id)}
        </div>
        <VoteStatus hasVoted={hasVoted} />
      </Card>
    </div>
  );
}

function Vote(props: SectionProps) {
  const { t } = useLocale();
  const { view, players } = props;
  const arrivals = useArrivals(view.votedIds);
  useMusic("tension");
  return (
    <div style={{ ...BODY, gap: 64 }}>
      <VoteHeading {...props} />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.max(view.playerIds.length, 1)}, minmax(0, 1fr))`,
          gap: 28,
        }}
      >
        {view.playerIds.map((id, index) => (
          <VoteTile
            key={id}
            id={id}
            index={index}
            hasVoted={view.votedIds.includes(id)}
            justArrived={arrivals.includes(id)}
            players={players}
          />
        ))}
      </div>
      <div
        style={{
          textAlign: "center",
          fontSize: 32,
          ...SECONDARY,
        }}
      >
        {t.imposter.vote.cantVoteSelf}
      </div>
    </div>
  );
}

type PhaseComponent = (props: SectionProps) => ReactNode;

const PHASES = {
  "word-check": WordCheck,
  clues: Clues,
  discuss: Discuss,
  vote: Vote,
  reveal: HostReveal,
  "last-chance": HostLastChance,
  result: HostResult,
} satisfies Record<ImposterPhase, PhaseComponent>;

function PhaseBody(props: SectionProps): ReactNode {
  const Phase = PHASES[props.view.phase];
  return <Phase {...props} />;
}

export interface HostProps {
  view: ImposterHostView;
  room: HostRoomView;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

export function Host({
  view,
  room,
  deadline,
  timerStartedAt,
  clock,
}: HostProps) {
  const { t } = useLocale();
  return (
    <div
      style={{
        height: "100%",
        padding: "44px 72px 40px",
        display: "flex",
        flexDirection: "column",
        gap: 28,
        overflow: "hidden",
      }}
    >
      <TvHeader
        variant="game"
        gameName={t.imposter.title}
        progress={format(t.imposter.progress.wordOf, {
          number: view.wordNumber,
          count: view.wordCount,
        })}
        roomCode={room.code}
        finalRoundsLeft={doubledRoundsLeft(view.pointsMultiplier, { number: view.wordNumber, count: view.wordCount })}
      />
      <PhaseEnter phaseKey={`${view.wordNumber}:${view.phase}`}>
        <PhaseBody
          view={view}
          players={room.players}
          deadline={deadline}
          timerStartedAt={timerStartedAt}
          clock={clock}
        />
      </PhaseEnter>
    </div>
  );
}
