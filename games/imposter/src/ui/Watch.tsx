// The reveal and the result for someone who joined mid-game: the no-TV stages, with nobody
// marked as "you". The players' own line below them is the screen's title there; here the
// stage has to bring one.
import { Marker } from "@opg/ui";
import type { WatchProps } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import { resultPath } from "./result-timeline";
import type { ImposterHostView } from "../state";
import { StageResult } from "./stage/Result";
import { StageReveal } from "./stage/Reveal";

/** A cancelled word's card is a title of its own. */
function hasOwnTitle(view: ImposterHostView): boolean {
  return view.phase === "result" && resultPath(view.caught) === "cancelled";
}

export function Watch({ view, room, deadline, timerStartedAt, clock }: WatchProps<ImposterHostView>) {
  const { t } = useLocale();
  const stage = { view, players: room.players, deadline, timerStartedAt, clock };
  return (
    <>
      {hasOwnTitle(view) ? null : (
        <Marker size={28} level={1}>
          {t.imposter.reveal.votesAreIn}
        </Marker>
      )}
      {view.phase === "result" ? <StageResult {...stage} me={null} /> : <StageReveal {...stage} />}
    </>
  );
}
