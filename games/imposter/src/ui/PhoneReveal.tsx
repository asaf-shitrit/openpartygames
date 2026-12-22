// Phone reveal: the same beats as the TV, held back until 200ms after the TV's big beat. A
// teaser buzzes a heartbeat until then, then the personal result lands with its own buzz. In
// a no-TV room the stage above carries the ceremony itself, so there is no TV to follow: the
// personal line lands with the stage's own verdict instead.
import { useRef } from "react";
import type { RefObject } from "react";
import type { PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import {
  anchorAt,
  Avatar,
  Card,
  EyesOnTv,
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
import { REVEAL_MS, type ImposterHostView, type ImposterPlayerView } from "../state";
import {
  phoneRevealBeats,
  personalReveal,
  revealRole,
} from "./reveal-timeline";
import type { PersonalReveal } from "./reveal-timeline";
import { PersonalNote } from "./stage/PersonalNote";
import { StageReveal } from "./stage/Reveal";
import { avatarOf, nameOf } from "./stage/common";

interface ResultCardProps {
  view: ImposterPlayerView;
  players: PlayerSummary[];
  personal: PersonalReveal;
  live: boolean;
  cardRef: RefObject<HTMLDivElement | null>;
}

function ResultCard({ view, players, personal, live, cardRef }: ResultCardProps) {
  const { t } = useLocale();
  const imposter = nameOf(players, view.imposterId, t.common.someone);
  return (
    // Never clipped: the tilt moves a tall card's corners a few px past its own box, and hiding
    // that cut the card's drawn edge off. The page's side padding is wide enough to hold them.
    <div ref={cardRef} style={{ flexGrow: 1, minWidth: 0, display: "flex", containerType: "inline-size" }}>
      <Card
        variant="L"
        tilt={-1}
        style={{
          flexGrow: 1,
          minWidth: 0,
          padding: "28px min(22px, 6%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          textAlign: "center",
        }}
      >
        {personal.celebrate ? (
          <div
            data-testid="reveal-burst"
            // Decorative only. It covers the whole card, so without this it swallows taps
            // on anything underneath for as long as the celebration runs.
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 0,
              pointerEvents: "none",
              // The burst's stickers fan out to `size`, wider than the card holding them.
              // Without this the page itself grows with it and the phone scrolls sideways
              // mid-celebration -- same fix as the confetti burst in PhoneResult.tsx.
              overflow: "hidden",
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
            maxWidth: "100%",
            overflowWrap: "break-word",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
          }}
        >
          <Avatar
            id={avatarOf(players, view.imposterId)}
            size={120}
            alt={format(t.imposter.avatarAlt, { name: imposter })}
          />
          {/* Shrinks with the card, so 200% text keeps its longest word whole. */}
          <Marker level={1} style={{ maxWidth: "100%", fontSize: "min(30px, 16cqi)" }}>
            {personal.headline}
          </Marker>
          <div style={{ fontSize: 19, fontWeight: 700 }}>{personal.sub}</div>
        </div>
      </Card>
    </div>
  );
}

interface PersonalProps extends ResultCardProps {
  noTv: boolean;
  me: PlayerSummary | null;
}

/** This phone's own news: a card of its own, or a line under the stage in a no-TV room. */
function Personal({ noTv, me, ...card }: PersonalProps) {
  if (!noTv) return <ResultCard {...card} />;
  const { personal, live, cardRef } = card;
  return (
    <PersonalNote
      me={me}
      headline={personal.headline}
      sub={personal.sub}
      level={1}
      celebration={personal.celebrate ? <StickerBurst live={live} count={14} size={340} /> : undefined}
      noteRef={cardRef}
    />
  );
}

/** Stage region above the controls: the room's ceremony, only in a no-TV room. */
function StageArea({
  stage,
  players,
  deadline,
  timerStartedAt,
  clock,
}: {
  stage: ImposterHostView | null;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}) {
  if (stage === null) return null;
  return (
    <StageReveal
      view={stage}
      players={players}
      deadline={deadline}
      timerStartedAt={timerStartedAt}
      clock={clock}
    />
  );
}

/** Controls region before the personal result lands: TV mode waits on the TV; a no-TV room
 * already shows the ceremony on its own stage above, so there is nothing extra to say here. */
function Waiting({ noTv, suspense }: { noTv: boolean; suspense: boolean }) {
  const { t } = useLocale();
  if (noTv) return null;
  return (
    <EyesOnTv
      detail={suspense ? t.imposter.reveal.hereItComes : t.imposter.reveal.votesAreInEllipsis}
      tempo={suspense ? "fast" : "slow"}
    />
  );
}

export interface PhoneRevealProps {
  view: ImposterPlayerView;
  players: PlayerSummary[];
  me: PlayerSummary | null;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  /** The host view, in a no-TV room only; the stage carries the ceremony this phone stages. */
  stage: ImposterHostView | null;
}

export function PhoneReveal(props: PhoneRevealProps) {
  const { t } = useLocale();
  const { view, players, me, stage } = props;
  const caught = view.caught === true;
  const role = revealRole(view.imposterId, me?.id ?? "", view.myVote);
  const imposter = nameOf(players, view.imposterId, t.common.someone);
  const personal = personalReveal(t, { caught, multiplier: view.pointsMultiplier }, role, imposter);
  // No TV to follow in a no-TV room: the stage's verdict and this line land together.
  const beats = phoneRevealBeats(caught, personal.haptic, stage === null ? undefined : 0);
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
        gameName={t.imposter.title}
        progress={t.imposter.progress.votesAreIn}
        right={<Timer deadline={props.deadline} clock={props.clock} />}
      />
      <StageArea
        stage={stage}
        players={players}
        deadline={props.deadline}
        timerStartedAt={props.timerStartedAt}
        clock={props.clock}
      />
      {personalReached ? (
        <Personal
          noTv={stage !== null}
          view={view}
          players={players}
          me={me}
          personal={personal}
          live={moment.live}
          cardRef={cardRef}
        />
      ) : (
        <Waiting noTv={stage !== null} suspense={suspense} />
      )}
    </>
  );
}
