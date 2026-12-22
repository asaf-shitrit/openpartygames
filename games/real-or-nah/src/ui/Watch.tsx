// The reveal for someone who joined mid-game: the fact, and each lie as the TV gets to it, in
// one column. This game plays on a shared screen only, so unlike the others it has no phone
// stage to borrow. Points and standings stay on the TV; they are nothing to someone not playing.
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { PlayerId, PlayerRoomView } from "@opg/protocol";
import { anchorAt, Card, Highlight, Icon, Stamp, useMoment } from "@opg/ui";
import type { WatchProps } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { revealDurationMs, revealPlan } from "../reveal-plan";
import { planLiesOf } from "../types";
import type { RonFooledLie, RonHostView, RonPlanLie, RonReveal } from "../types";
import { Person, PromptText } from "./common";
import { hostRevealBeats, revealProgress } from "./reveal-timeline";
import type { RevealProgress } from "./reveal-timeline";

const COLUMN = { display: "flex", flexDirection: "column", gap: 10 } as const;
const QUIET = { fontSize: 16, fontWeight: 700, color: "var(--opg-ink-secondary)" } as const;

/** A lie on the stage, and how much of it the TV has given away. */
interface ShownLie {
  lie: RonFooledLie;
  authorShown: boolean;
  fooledShown: boolean;
}

/** The lies the TV has reached, in its own order: the ones nobody fell for, then the rest. */
function shownLies(reveal: RonReveal, plan: readonly RonPlanLie[], progress: RevealProgress): ShownLie[] {
  const byId = new Map(reveal.lies.map((lie) => [lie.optionId, lie]));
  const duds = progress.dudsShown ? plan.filter((each) => each.fooledCount === 0) : [];
  const steps = [
    ...duds.map(({ optionId }) => ({ optionId, authorShown: true, fooledShown: true })),
    ...progress.lies
      .filter((each) => each.shown)
      .map(({ optionId, flipped, fooledShown }) => ({ optionId, authorShown: flipped, fooledShown })),
  ];
  return steps.flatMap(({ optionId, ...shown }) => {
    // A lie whose author was removed mid-reveal has left the ballot.
    const lie = byId.get(optionId);
    return lie === undefined ? [] : [{ lie, ...shown }];
  });
}

function People({ ids, room }: { ids: readonly PlayerId[]; room: PlayerRoomView }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px" }}>
      {ids.map((id) => (
        <Person key={id} room={room} id={id} avatarSize={28} fontSize={17} />
      ))}
    </div>
  );
}

/** A quiet label with whatever it names beside it, wrapping under it when there is no room. */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
      <span style={QUIET}>{label}</span>
      {children}
    </div>
  );
}

function Author({ id, room, t }: { id: PlayerId | null; room: PlayerRoomView; t: Dictionary }) {
  if (id === null) return <span style={{ fontSize: 17, fontWeight: 700 }}>{t.realOrNah.houseLie}</span>;
  return <Person room={room} id={id} avatarSize={28} fontSize={17} />;
}

function Fooled({ ids, room, t }: { ids: readonly PlayerId[]; room: PlayerRoomView; t: Dictionary }) {
  if (ids.length === 0) return <div style={QUIET}>{t.realOrNah.fooledNobody}</div>;
  return (
    <Labelled label={t.realOrNah.colFooled}>
      <People ids={ids} room={room} />
    </Labelled>
  );
}

function LieCard({ shown, room, t }: { shown: ShownLie; room: PlayerRoomView; t: Dictionary }) {
  const { lie, authorShown, fooledShown } = shown;
  return (
    <Card style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 6 }}>
      <div dir="auto" style={{ fontSize: 19, fontWeight: 700, overflowWrap: "anywhere" }}>
        {lie.text}
      </div>
      {authorShown ? (
        <Labelled label={t.realOrNah.colWrittenBy}>
          <Author id={lie.authorId} room={room} t={t} />
        </Labelled>
      ) : null}
      {fooledShown ? <Fooled ids={lie.fooledIds} room={room} t={t} /> : null}
    </Card>
  );
}

function Finders({ ids, room, t }: { ids: readonly PlayerId[]; room: PlayerRoomView; t: Dictionary }) {
  if (ids.length === 0) {
    return (
      <div style={{ ...QUIET, display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name="eye-off" size={20} />
        {t.realOrNah.nobodyFoundIt}
      </div>
    );
  }
  return (
    <Labelled label={t.realOrNah.foundByLabel}>
      <People ids={ids} room={room} />
    </Labelled>
  );
}

/** The fact, its blank filled in on the beat the TV fills it. */
function FactCard({ view, reveal, progress, room, t }: {
  view: RonHostView;
  reveal: RonReveal;
  progress: RevealProgress;
  room: PlayerRoomView;
  t: Dictionary;
}) {
  return (
    <Card variant="M" style={{ padding: "14px 16px", ...COLUMN }}>
      <PromptText
        prompt={view.prompt}
        answer={progress.truthShown ? reveal.answer : null}
        blank={{ width: 90, height: 12 }}
        level={1}
        style={{ fontSize: 19, fontWeight: 400, lineHeight: 1.35 }}
      />
      {progress.truthShown ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <Highlight style={{ padding: "0 8px" }}>
            <span style={{ fontSize: 22, fontWeight: 700, overflowWrap: "anywhere" }}>{reveal.answer}</span>
          </Highlight>
          {progress.truthStamped ? <Stamp size={22}>{t.realOrNah.realStamp}</Stamp> : null}
        </div>
      ) : (
        <div style={QUIET}>{t.realOrNah.votesBeingRead}</div>
      )}
      {progress.truthFindersShown ? <Finders ids={reveal.foundByIds} room={room} t={t} /> : null}
    </Card>
  );
}

function RevealColumn(props: WatchProps<RonHostView> & { reveal: RonReveal }) {
  const { view, reveal, room } = props;
  const { t } = useLocale();
  const plan = useMemo(() => planLiesOf(reveal), [reveal]);
  const segments = useMemo(() => revealPlan({ lies: plan }), [plan]);
  const beats = useMemo(() => hostRevealBeats(segments), [segments]);
  const startedAt = anchorAt(props.timerStartedAt, props.deadline, revealDurationMs({ lies: plan }));
  const progress = revealProgress(segments, beats, useMoment(beats, startedAt, props.clock));
  return (
    <div style={COLUMN}>
      <FactCard view={view} reveal={reveal} progress={progress} room={room} t={t} />
      {shownLies(reveal, plan, progress).map((shown) => (
        <LieCard key={shown.lie.optionId} shown={shown} room={room} t={t} />
      ))}
    </div>
  );
}

export function Watch(props: WatchProps<RonHostView>) {
  return props.view.reveal === null ? null : <RevealColumn {...props} reveal={props.view.reveal} />;
}
