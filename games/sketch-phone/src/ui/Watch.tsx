// The replay and the favourite for someone who joined mid-game: the chain as a no-TV phone
// shows it, the newest link and the one it came from, so nothing new lands below the fold.
import { Marker } from "@opg/ui";
import type { WatchProps } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { SketchHostView } from "../state";
import { nameOf } from "./common";
import { FavouriteStage, NewestLinks } from "./Phone";

function Replay({ view, room, clock }: WatchProps<SketchHostView>) {
  const { t } = useLocale();
  const owner = view.ownerId === null ? t.common.someone : nameOf(room.players, view.ownerId, t.common.someone);
  return (
    <>
      <Marker size={28} level={1} style={{ overflowWrap: "anywhere" }}>
        {format(t.sketchPhone.chainOfName, { name: owner })}
      </Marker>
      <NewestLinks view={view} players={room.players} clock={clock} />
    </>
  );
}

export function Watch(props: WatchProps<SketchHostView>) {
  const { view, room, clock } = props;
  if (view.phase === "favourite") {
    return <FavouriteStage view={view} room={room} players={room.players} clock={clock} />;
  }
  return <Replay {...props} />;
}
