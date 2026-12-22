// The reveal and the gallery for someone who joined mid-game: the host screens at phone size,
// the same way a no-TV phone stages them.
import type { WatchProps } from "@opg/ui";
import type { DoodleHostView } from "../state";
import { HostGallery } from "./HostGallery";
import { HostReveal } from "./HostReveal";

export function Watch({ view, room, deadline, timerStartedAt, clock }: WatchProps<DoodleHostView>) {
  if (view.phase === "gallery") {
    return <HostGallery entries={view.gallery ?? []} players={room.players} clock={clock} />;
  }
  return (
    <HostReveal
      view={view}
      players={room.players}
      deadline={deadline}
      timerStartedAt={timerStartedAt}
      clock={clock}
      compact
    />
  );
}
