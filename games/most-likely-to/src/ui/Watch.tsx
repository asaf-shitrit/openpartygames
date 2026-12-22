// The reveal for someone who joined mid-game: the no-TV stage, with nobody marked as "you".
import type { WatchProps } from "@opg/ui";
import type { MltHostView } from "../state";
import { StageReveal } from "./stage/Reveal";

export function Watch({ view, room, deadline, timerStartedAt, clock }: WatchProps<MltHostView>) {
  return (
    <StageReveal
      view={view}
      players={room.players}
      me={null}
      deadline={deadline}
      timerStartedAt={timerStartedAt}
      clock={clock}
    />
  );
}
