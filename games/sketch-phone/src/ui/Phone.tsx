// Phone screens for Sketch Phone: writing a phrase, drawing, describing, the sent-away wait,
// presenting and watching a replay, voting, and the favourite. In a no-TV room the phone also
// carries the chain itself, so a phones-only table still sees what a shared screen would show.
import type { CSSProperties, ReactNode } from "react";
import type { PlayerRoomView, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import { Card, PhoneScreen, PhoneStrip, PhaseEnter, Timer, phoneRoomCode } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchAction, SketchPlayerView } from "../state";
import { nameOf } from "./common";
import type { BodyProps } from "./phone-body";
import { ProgressStrip } from "./phone-pieces";
import { PhoneDraw } from "./PhoneDraw";
import { FavouriteStage } from "./PhoneFavourite";
import { ReplayStage } from "./PhoneReplay";
import { SentStage } from "./PhoneSent";
import { TimesUpStage } from "./PhoneTimesUp";
import { VoteStage } from "./PhoneVote";
import { DescribeStage, WriteStage } from "./PhoneWords";
import { isWorking, useTimesUp } from "./useTimesUp";

/** The replay's line under the game's name: how far a presenter's chain has got, or whose it is. */
function replayLabel(t: Dictionary, view: SketchPlayerView, players: PlayerSummary[], noTv: boolean): string {
  // A phone-only room has no TV header naming the chain, so the strip names whose it is.
  if (noTv && view.ownerId !== null) {
    return format(t.sketchPhone.chainOfName, { name: nameOf(players, view.ownerId, t.common.someone) });
  }
  if (view.isPresenter) {
    return format(t.sketchPhone.linkOf, { current: view.links?.length ?? 0, count: view.linkCount });
  }
  return format(t.sketchPhone.chainOfShort, { current: view.chainNumber, count: view.chainCount });
}

function progressLabel(t: Dictionary, view: SketchPlayerView, players: PlayerSummary[], noTv: boolean): string {
  if (view.phase === "replay") return replayLabel(t, view, players, noTv);
  if (view.phase === "vote" || view.phase === "favourite") {
    return format(t.sketchPhone.chainOfShort, { current: view.chainNumber, count: view.chainCount });
  }
  if (view.phase === "write") return t.sketchPhone.startChain;
  return format(t.sketchPhone.roundOf, { round: view.roundNumber, count: view.roundCount });
}

// ---------- the screen ----------

/** A round's own controls, under who has handed in when there is no TV to show it. */
function RoundBody({ view, players, noTv, children }: BodyProps & { children: ReactNode }) {
  return (
    <>
      {noTv ? <ProgressStrip ids={view.playerIds} doneIds={view.doneIds} players={players} /> : null}
      {children}
    </>
  );
}

function DrawBody(props: BodyProps) {
  return (
    <RoundBody {...props}>
      <PhoneDraw
        view={props.view}
        roomCode={props.room.code}
        startedAt={props.timerStartedAt}
        clock={props.clock}
        send={props.send}
      />
    </RoundBody>
  );
}

const BODIES = {
  write: (props) => (
    <RoundBody {...props}>
      <WriteStage {...props} />
    </RoundBody>
  ),
  describe: (props) => (
    <RoundBody {...props}>
      <DescribeStage {...props} />
    </RoundBody>
  ),
  draw: DrawBody,
  replay: (props) => <ReplayStage {...props} />,
  vote: (props) => <VoteStage {...props} />,
  favourite: (props) => <FavouriteStage {...props} />,
} satisfies Record<BodyProps["view"]["phase"], (props: BodyProps) => ReactNode>;

/**
 * A player the round pulled in after the links were dealt has nothing of its own to hand in.
 * `myDone` is true for them (the room is not waiting on a link that does not exist), so this has
 * to be checked first, or they would read "Sent it!" about a phrase they never wrote.
 */
function WaitingCard() {
  const { t } = useLocale();
  return (
    <Card style={{ padding: 20, textAlign: "center" }}>
      <div style={{ fontSize: 18, fontWeight: 700 }}>{t.sketchPhone.waitingOnLink}</div>
    </Card>
  );
}

function bodyFor(props: BodyProps): ReactNode {
  if (isWorking(props.view) && props.view.myLinkId === null) return <WaitingCard />;
  if (props.view.myDone && isWorking(props.view)) return <SentStage {...props} />;
  return BODIES[props.view.phase](props);
}

/**
 * The drawing pad takes exactly the height the strip leaves, so its toolbar can sit at the bottom
 * edge and the canvas gets what is left. Every other phase may outgrow the phone and scroll.
 */
function frameStyle(view: SketchPlayerView): CSSProperties {
  return view.phase === "draw" && !view.myDone ? { flex: "1 1 0", minHeight: 0 } : { flex: "1 0 auto" };
}

function phaseKeyOf(view: SketchPlayerView, timesUp: boolean): string {
  const key = `${view.phase}:${view.chainNumber}:${view.myLinkId ?? ""}:${view.myDone}`;
  return timesUp ? `${key}:times-up` : key;
}

export interface PhoneProps {
  view: SketchPlayerView;
  room: PlayerRoomView;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  send: (action: SketchAction) => void;
  /** The host view in a no-TV room; null when a shared screen is showing. */
  stage: unknown;
}

export function Phone(props: PhoneProps) {
  const { t } = useLocale();
  const noTv = props.stage !== null;
  const players = props.room.players;
  const ranOut = useTimesUp(props.view, props.deadline, props.clock);
  // The round that ran out, while that is what the screen is about.
  const { view, deadline } = ranOut ?? props;
  const body: BodyProps = { ...props, view, deadline, players, noTv };
  return (
    <PhoneScreen roomCode={phoneRoomCode(props.room)} fit>
      <PhoneStrip
        gameName={t.sketchPhone.title}
        progress={progressLabel(t, view, players, noTv)}
        right={<Timer deadline={deadline} clock={props.clock} size={78} startedAt={props.timerStartedAt} haptics />}
      />
      <PhaseEnter phaseKey={phaseKeyOf(view, ranOut !== null)} style={frameStyle(view)}>
        {ranOut === null ? bodyFor(body) : <TimesUpStage {...body} />}
      </PhaseEnter>
    </PhoneScreen>
  );
}
