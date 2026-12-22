// TV host screens for Sketch Phone. One body per phase, all data from SketchHostView: the round
// with its roster, the replay of one chain, its vote and its favourite.
import type { ReactNode } from "react";
import type { HostRoomView, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import { PhaseEnter, TvHeader } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchHostView, SketchPhase } from "../state";
import { nameOf } from "./common";
import type { SectionProps } from "./host-section";
import { FavouriteStage } from "./HostFavourite";
import { ReplayStage } from "./HostReplay";
import { RoundStage } from "./HostRound";
import { VoteStage } from "./HostVote";

function chainProgress(t: Dictionary, view: SketchHostView, players: PlayerSummary[]): string {
  const name = view.ownerId === null ? "" : nameOf(players, view.ownerId, t.common.someone);
  return format(t.sketchPhone.chainOf, { current: view.chainNumber, count: view.chainCount, name });
}

function progressFor(t: Dictionary, view: SketchHostView, players: PlayerSummary[]): string {
  if (view.phase === "replay" || view.phase === "vote" || view.phase === "favourite") {
    return chainProgress(t, view, players);
  }
  if (view.phase === "write") return t.sketchPhone.progressWrite;
  return format(t.sketchPhone.roundOf, { round: view.roundNumber, count: view.roundCount });
}

const PHASES = {
  write: RoundStage,
  draw: RoundStage,
  describe: RoundStage,
  replay: ReplayStage,
  vote: VoteStage,
  favourite: FavouriteStage,
} satisfies Record<SketchPhase, (props: SectionProps) => ReactNode>;

export interface HostProps {
  view: SketchHostView;
  room: HostRoomView;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

export function Host({ view, room, deadline, timerStartedAt, clock }: HostProps) {
  const { t } = useLocale();
  const Phase = PHASES[view.phase];
  return (
    <div style={{ height: "100%", padding: "44px 72px 40px", display: "flex", flexDirection: "column", gap: 24, overflow: "hidden" }}>
      <TvHeader
        variant="game"
        gameName={t.sketchPhone.title}
        progress={progressFor(t, view, room.players)}
        roomCode={room.code}
      />
      <PhaseEnter phaseKey={`${view.phase}:${view.chainNumber}:${view.revealed}`}>
        <Phase view={view} players={room.players} deadline={deadline} timerStartedAt={timerStartedAt} clock={clock} />
      </PhaseEnter>
    </div>
  );
}
