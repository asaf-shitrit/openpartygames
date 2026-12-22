// Phone reveal: the same beats as the TV, held back until 200ms after the TV's verdict.
// A teaser stays up until then, then the personal result lands with its own buzz.
import { useRef } from "react";
import type { RefObject } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import {
  anchorAt,
  Card,
  EyesOnTv,
  formatPoints,
  Marker,
  PhoneStrip,
  reached,
  StickerBurst,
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
import { controlsHeadingLevel, nameOf, PromptLine } from "./common";
import { personalReveal, phoneRevealBeats } from "./reveal-timeline";
import type { PersonalReveal } from "./reveal-timeline";
import { StageReveal } from "./stage/Reveal";

function ResultCard({
  personal,
  live,
  totals,
  me,
  cardRef,
  level,
}: {
  level: 1 | 2;
  personal: PersonalReveal;
  live: boolean;
  totals: Record<string, number>;
  me: PlayerId;
  cardRef: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useLocale();
  const total = totals[me] ?? 0;
  return (
    <div ref={cardRef} style={{ flexGrow: 1, display: "flex" }}>
      <Card
        variant="L"
        tilt={-1}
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
        {personal.celebrate ? (
          <div
            data-testid="reveal-burst"
            // Decorative only, so without `pointerEvents: none` it would swallow taps on
            // anything underneath for as long as the celebration runs. `overflow: hidden`
            // matters too: the burst's golden-angle fan (packages/ui/src/fx/StickerBurst.tsx)
            // places stickers by a fixed `size`, not a share of the card's own width, so on
            // the narrowest phones this card is narrower than the burst it hosts. Without a
            // clip at the card's own edge, the widest stickers ride past it onto the page and
            // the page itself starts scrolling sideways — this box exists to be that clip.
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
        ) : null}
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
          <Marker size={30} level={level}>
            {personal.headline}
          </Marker>
          <div style={{ fontSize: 19, fontWeight: 700 }}>{personal.sub}</div>
          <div style={{ fontSize: 17, color: "var(--opg-ink-secondary)" }}>
            {format(t.mostLikelyTo.totalPoints, { points: formatPoints(total) })}
          </div>
        </div>
      </Card>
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
}: {
  stage: MltHostView | null;
  players: PlayerSummary[];
  me: PlayerId | null;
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
      <PromptLine prompt={prompt} size={20} level={1} />
      <EyesOnTv
        detail={suspense ? t.mostLikelyTo.hereItComes : t.mostLikelyTo.votesAreIn}
        tempo={suspense ? "fast" : "slow"}
      />
    </>
  );
}

export function PhoneReveal(props: PhoneRevealProps) {
  const { view, players, me, stage } = props;
  const { t } = useLocale();
  const meId = me?.id ?? "";
  const personal = buildPersonal(t, view, players, meId);
  // No TV to follow in a no-TV room: the stage's verdict and this line land together.
  const beats = phoneRevealBeats(personal.haptic, stage === null ? undefined : 0);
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
        progress={t.mostLikelyTo.verdictProgress}
        right={<Timer deadline={props.deadline} clock={props.clock} />}
      />
      <StageArea
        stage={stage}
        players={players}
        me={me?.id ?? null}
        deadline={props.deadline}
        timerStartedAt={props.timerStartedAt}
        clock={props.clock}
      />
      {personalReached ? (
        <ResultCard
          personal={personal}
          live={moment.live}
          totals={view.totals}
          me={meId}
          cardRef={cardRef}
          // A no-TV room's stage above already holds the h1 (the prompt).
          level={controlsHeadingLevel(stage !== null)}
        />
      ) : (
        <Waiting noTv={stage !== null} prompt={view.prompt} suspense={suspense} t={t} />
      )}
    </>
  );
}
