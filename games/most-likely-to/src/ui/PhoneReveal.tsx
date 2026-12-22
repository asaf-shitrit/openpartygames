// Phone reveal: the same beats as the TV, held back until 200ms after the TV's verdict.
// A teaser stays up until then, then the personal result lands with its own buzz.
import { useRef } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import {
  anchorAt,
  Avatar,
  Card,
  EyesOnTv,
  formatPoints,
  Icon,
  Marker,
  PhoneStrip,
  PINNED_BAR_STYLE,
  reached,
  StickerBurst,
  StickyNote,
  Timer,
  useBeatEntries,
  useBuzz,
  useMoment,
} from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import {
  REVEAL_MS,
  type MltHostView,
  type MltOutcome,
  type MltPlayerView,
  type MltReveal,
} from "../state";
import { avatarOf, controlsHeadingLevel, nameOf, PromptTitle } from "./common";
import { nextNoteText } from "./HostReveal";
import { personalReveal, phoneRevealBeats, spotlightIds } from "./reveal-timeline";
import type { PersonalReveal } from "./reveal-timeline";
import { StageReveal } from "./stage/Reveal";

/**
 * Decorative only, so without `pointerEvents: none` it would swallow taps on anything underneath
 * for as long as the celebration runs. `overflow: hidden` matters too: the burst's golden-angle
 * fan (packages/ui/src/fx/StickerBurst.tsx) places stickers by a fixed `size`, not a share of the
 * card's own width, so on the narrowest phones the card is narrower than the burst it hosts.
 * Without a clip at the card's own edge, the widest stickers ride past it onto the page and the
 * page itself starts scrolling sideways — this box exists to be that clip.
 */
function Burst({ personal, live }: { personal: PersonalReveal; live: boolean }) {
  if (!personal.celebrate) return null;
  return (
    <div
      data-testid="reveal-burst"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        overflow: "hidden",
        borderRadius: "inherit",
      }}
    >
      <StickerBurst live={live} count={14} size={340} />
    </div>
  );
}

interface ResultProps {
  personal: PersonalReveal;
  total: number;
  /** The phone's own title: h1 alone, h2 under a no-TV room's staged prompt. */
  level: 1 | 2;
  cardRef: RefObject<HTMLDivElement | null>;
}

const RESULT_AVATARS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "center",
  gap: 12,
};

/** The avatars that belong on this result: the pick or the tie, or this player when nobody won. */
function resultAvatarIds(outcome: MltOutcome, me: PlayerId): PlayerId[] {
  const ids = spotlightIds(outcome);
  return ids.length === 0 ? [me] : ids;
}

function ResultCard({
  personal,
  live,
  total,
  avatarIds,
  players,
  cardRef,
  level,
}: ResultProps & { live: boolean; avatarIds: PlayerId[]; players: PlayerSummary[] }) {
  const { t } = useLocale();
  return (
    <div ref={cardRef} style={{ flexGrow: 1, display: "flex" }}>
      <Card
        variant="L"
        tilt={-1}
        background={personal.celebrate ? "var(--opg-highlight-soft)" : undefined}
        style={{
          flexGrow: 1,
          padding: "28px 22px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          textAlign: "center",
          position: "relative",
        }}
      >
        <Burst personal={personal} live={live} />
        <div
          data-testid="reveal-content"
          style={{
            position: "relative",
            zIndex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
          }}
        >
          <div style={RESULT_AVATARS}>
            {avatarIds.map((id) => (
              <Avatar
                key={id}
                id={avatarOf(players, id)}
                size={avatarIds.length > 1 ? 96 : 150}
                alt={format(t.mostLikelyTo.avatarAlt, {
                  name: nameOf(players, id, t.common.someone),
                })}
              />
            ))}
          </div>
          <Marker size={34} level={level}>
            {personal.headline}
          </Marker>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{personal.sub}</div>
          <div style={{ fontSize: 17, color: "var(--opg-ink-secondary)" }}>
            {format(t.mostLikelyTo.totalPoints, { points: formatPoints(total) })}
          </div>
        </div>
      </Card>
    </div>
  );
}

const NOTE_HEADLINE: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.2 };

/**
 * A no-TV phone's own result: one sticky note under the stage, pinned to the bottom edge so it
 * is on screen even where a full room's list makes the page scroll.
 */
function ResultNote({ personal, total, level, cardRef }: ResultProps) {
  const { t } = useLocale();
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div data-testid="own-result" style={{ ...PINNED_BAR_STYLE, marginTop: "auto" }}>
      <div ref={cardRef}>
        <StickyNote tilt={0.6} style={{ padding: "10px 14px" }}>
          <div
            data-testid="reveal-content"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 12px" }}
          >
            {personal.celebrate ? <Icon name="check" size={28} /> : null}
            <div style={{ flex: "1 1 150px", minWidth: 0 }}>
              <Heading style={NOTE_HEADLINE}>{personal.headline}</Heading>
              <div style={{ fontSize: 17 }}>{personal.sub}</div>
            </div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>
              {format(t.mostLikelyTo.totalPoints, { points: formatPoints(total) })}
            </div>
          </div>
        </StickyNote>
      </div>
    </div>
  );
}

/** Stands in for a reveal that has not reached this phone yet: reads as "no votes". */
const NO_REVEAL: MltReveal = {
  playerIds: [],
  tally: {},
  outcome: { kind: "no-votes" },
  matchedIds: [],
};

interface LandedProps {
  noTv: boolean;
  personal: PersonalReveal;
  live: boolean;
  view: MltPlayerView;
  me: PlayerId;
  players: PlayerSummary[];
  cardRef: RefObject<HTMLDivElement | null>;
}

/** This phone's result: the whole screen beside a TV, one pinned note under the stage without. */
function Result({ noTv, personal, live, view, me, players, cardRef }: LandedProps) {
  const reveal = view.reveal ?? NO_REVEAL;
  const shared: ResultProps = {
    personal,
    total: view.totals[me] ?? 0,
    // A no-TV room's stage above already holds the h1 (the prompt).
    level: controlsHeadingLevel(noTv),
    cardRef,
  };
  if (noTv) return <ResultNote {...shared} />;
  return (
    <ResultCard
      {...shared}
      live={live}
      avatarIds={resultAvatarIds(reveal.outcome, me)}
      players={players}
    />
  );
}

function pickedIdOf(outcome: MltOutcome): PlayerId | null {
  return outcome.kind === "picked" ? outcome.pickedId : null;
}

/** This phone's personal reveal card, built from the frozen reveal. */
function buildPersonal(
  t: Dictionary,
  view: MltPlayerView,
  players: PlayerSummary[],
  meId: PlayerId,
): PersonalReveal {
  const reveal = view.reveal ?? NO_REVEAL;
  const pickedId = pickedIdOf(reveal.outcome);
  return personalReveal(t, {
    outcome: reveal.outcome,
    me: meId,
    myVote: view.myVote,
    matched: reveal.matchedIds.includes(meId),
    pickedName: pickedId === null ? null : nameOf(players, pickedId, t.common.someone),
    multiplier: view.pointsMultiplier,
  });
}

export interface PhoneRevealProps {
  view: MltPlayerView;
  players: PlayerSummary[];
  me: PlayerSummary | null;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  /** The host view, in a no-TV room only; the stage carries the ceremony this phone stages. */
  stage: MltHostView | null;
}

/** Stage region above the controls: the room's ceremony, only in a no-TV room. */
function StageArea({
  stage,
  players,
  me,
  deadline,
  timerStartedAt,
  clock,
  burst,
}: {
  burst: ReactNode;
  stage: MltHostView | null;
  players: PlayerSummary[];
  me: PlayerId;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}) {
  if (stage === null) return null;
  return (
    <StageReveal
      view={stage}
      players={players}
      me={me}
      deadline={deadline}
      timerStartedAt={timerStartedAt}
      clock={clock}
      burst={burst}
    />
  );
}

/** Controls region before the personal result lands: TV mode waits on the TV; a no-TV room
 * already shows the ceremony on its own stage above, so there is nothing extra to say here. */
function Waiting({
  noTv,
  prompt,
  suspense,
  t,
}: {
  noTv: boolean;
  prompt: string;
  suspense: boolean;
  t: Dictionary;
}) {
  if (noTv) return null;
  return (
    <>
      <PromptTitle prompt={prompt} size={24} level={1} />
      <EyesOnTv
        detail={suspense ? t.mostLikelyTo.hereItComes : t.mostLikelyTo.votesAreIn}
        tempo={suspense ? "fast" : "slow"}
      />
    </>
  );
}

/** Which prompt this is; a no-TV phone swaps in what comes next, the note the TV tapes up. */
function stripProgress(t: Dictionary, view: MltPlayerView, showNext: boolean): string {
  if (showNext) return nextNoteText(t, view.roundNumber, view.roundCount);
  return format(t.mostLikelyTo.promptOf, { round: view.roundNumber, count: view.roundCount });
}

export function PhoneReveal(props: PhoneRevealProps) {
  const { view, players, me, stage } = props;
  const { t } = useLocale();
  const meId = me?.id ?? "";
  const noTv = stage !== null;
  const personal = buildPersonal(t, view, players, meId);
  // No TV to follow in a no-TV room: the stage's verdict and this line land together.
  const beats = phoneRevealBeats(personal.haptic, noTv ? 0 : undefined);
  const startedAt = anchorAt(props.timerStartedAt, props.deadline, REVEAL_MS);
  const moment = useMoment(beats, startedAt, props.clock);
  const buzz = useBuzz();
  const cardRef = useRef<HTMLDivElement>(null);
  const suspense = reached(moment, beats, "suspense");
  const personalReached = reached(moment, beats, "personal");

  useBeatEntries(beats, moment, (beat) => {
    if (beat.haptic === undefined) return;
    buzz(beat.haptic, cardRef.current);
  });

  return (
    <>
      <PhoneStrip
        gameName={t.mostLikelyTo.title}
        progress={stripProgress(t, view, noTv && reached(moment, beats, "next"))}
        right={<Timer deadline={props.deadline} clock={props.clock} />}
      />
      <StageArea
        stage={stage}
        players={players}
        me={meId}
        deadline={props.deadline}
        timerStartedAt={props.timerStartedAt}
        clock={props.clock}
        burst={<Burst personal={personal} live={moment.live} />}
      />
      {personalReached ? (
        <Result
          noTv={noTv}
          personal={personal}
          live={moment.live}
          view={view}
          me={meId}
          players={players}
          cardRef={cardRef}
        />
      ) : (
        <Waiting noTv={noTv} prompt={view.prompt} suspense={suspense} t={t} />
      )}
    </>
  );
}
