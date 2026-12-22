// The TV while everyone works: what to do, how far through the chain the room is, and who is done.
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Card, Icon, Timer } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { kindOfStep, type SketchPhase } from "../state";
import { nameOf, statusLabel } from "./common";
import { BODY } from "./host-section";
import type { SectionProps } from "./host-section";
import { PlayerAvatar, TaskHeading } from "./pieces";

// ---------- the round track ----------

type StepState = "done" | "current" | "ahead";

const STEP_LOOKS = {
  done: { background: "var(--opg-card)", border: "4px solid var(--opg-ink)", color: "var(--opg-ink)" },
  current: { background: "var(--opg-ink)", border: "4px solid var(--opg-ink)", color: "var(--opg-paper)" },
  ahead: {
    background: "rgba(255, 255, 255, 0.6)",
    border: "3px dashed var(--opg-muted)",
    color: "var(--opg-ink-secondary)",
  },
} satisfies Record<StepState, { background: string; border: string; color: string }>;

function stepState(step: number, current: number): StepState {
  if (step === current) return "current";
  return step < current ? "done" : "ahead";
}

function stepLabel(t: Dictionary, step: number): string {
  if (step === 0) return t.sketchPhone.progressWrite;
  return kindOfStep(step) === "drawing" ? t.sketchPhone.progressDraw : t.sketchPhone.progressDescribe;
}

function StepIcon({ state }: { state: StepState }) {
  if (state === "ahead") return null;
  if (state === "current") return <Icon name="pencil" size={24} />;
  return <Icon name="check" size={24} color="var(--opg-done)" />;
}

/** Every round the room was dealt, in order: ticked, being played, or still to come. */
function RoundTrack({ round, count, t }: { round: number; count: number; t: Dictionary }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      {Array.from({ length: count }, (_, step) => {
        const state = stepState(step, round - 1);
        return (
          <div
            key={step}
            aria-current={state === "current" ? "step" : undefined}
            style={{
              height: 60,
              padding: "0 20px",
              display: "flex",
              alignItems: "center",
              gap: 8,
              borderRadius: "var(--opg-radius-button)",
              fontSize: 28,
              fontWeight: 700,
              ...STEP_LOOKS[state],
            }}
          >
            <StepIcon state={state} />
            {stepLabel(t, step)}
          </div>
        );
      })}
    </div>
  );
}

// ---------- the roster ----------

/** A little different for each seat, so the row looks laid out by hand. */
const TILTS = [-1.5, 1, -1, 1.5, -0.6, 0.8, -1.2, 0.6] as const;

function StatusCard({ id, seat, players, done, working }: {
  id: PlayerId;
  seat: number;
  players: PlayerSummary[];
  done: boolean;
  working: string | null;
}) {
  const { t } = useLocale();
  return (
    <Card
      variant={seat % 2 === 0 ? "M" : "Malt"}
      tilt={TILTS[seat % TILTS.length]}
      style={{ width: 300, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "14px 12px" }}
    >
      <PlayerAvatar id={id} players={players} size={72} />
      <div style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.2, textAlign: "center", overflowWrap: "anywhere" }}>
        {nameOf(players, id, t.common.someone)}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontSize: 28,
          fontWeight: 700,
          lineHeight: 1.2,
          color: done ? "var(--opg-done)" : "var(--opg-ink-secondary)",
        }}
      >
        {done ? <Icon name="check" size={26} /> : null}
        {done ? t.sketchPhone.done : working}
      </div>
    </Card>
  );
}

// ---------- the stage ----------

function headingOf(t: Dictionary, phase: SketchPhase): string {
  if (phase === "write") return t.sketchPhone.everyoneIsWriting;
  return phase === "draw" ? t.sketchPhone.drawWhatYouGot : t.sketchPhone.describeWhatYouGot;
}

export function RoundStage({ view, players, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  const writing = view.phase === "write";
  const working = statusLabel(t, view.phase);
  return (
    <div style={{ ...BODY, gap: 22 }}>
      {writing ? null : <RoundTrack round={view.roundNumber} count={view.roundCount} t={t} />}
      <TaskHeading size={writing ? 100 : 92}>{headingOf(t, view.phase)}</TaskHeading>
      <div style={{ maxWidth: 1300, fontSize: 34, fontWeight: 700, lineHeight: 1.3, textAlign: "center", color: "var(--opg-ink-secondary)" }}>
        {writing ? t.sketchPhone.writeOnTv : t.sketchPhone.chainsMoved}
      </div>
      <Timer deadline={deadline} clock={clock} size={writing ? 150 : 124} startedAt={timerStartedAt} ticks />
      <div style={{ maxWidth: 1278, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "20px 26px" }}>
        {view.playerIds.map((id, seat) => (
          <StatusCard key={id} id={id} seat={seat} players={players} done={view.doneIds.includes(id)} working={working} />
        ))}
      </div>
    </div>
  );
}
