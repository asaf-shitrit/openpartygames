// Renders one of LIVE_SCREENS. See live-screens.ts.
import type { ReactNode } from "react";
import type { GameSummary, HostRoomView, PlayerRoomView } from "@opg/protocol";
import { REACTIONS } from "@opg/protocol";
import { useLocale } from "@opg/i18n";
import { ReactionBar } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { gameUiFor, LANDING_GAMES } from "../games";
import { makeGame, makePlayer } from "../screens/fixtures/room";
import { withLocalizedGames } from "../screens/localize-games";
import { PhoneWaiting } from "../screens/PhoneWaiting";
import { StageReactions } from "../screens/StageReactions";
import type { LiveReaction } from "../useLiveReactions";
import type { LiveScreenSpec } from "./live-screens";
import { SCREENS, timingOf } from "./screens";
import type { HostCase } from "./screens";

/** One of each reaction, from the first four players: a full stage. */
function fullStage(room: HostRoomView | PlayerRoomView): LiveReaction[] {
  return room.players.slice(0, REACTIONS.length).flatMap((player, slot) => {
    const reaction = REACTIONS[slot];
    return reaction === undefined ? [] : [{ key: slot, slot, playerId: player.id, reaction }];
  });
}

/** A stage with every reaction slot taken, the most a screen ever has to make room for. */
export function FullReactions({ room, children }: { room: HostRoomView | PlayerRoomView; children: ReactNode }) {
  return (
    <StageReactions reactions={fullStage(room)} players={room.players}>
      {children}
    </StageReactions>
  );
}

function ignoreReaction(): void {
  // The gallery renders screens; nothing it does reaches a room.
}

/** The reaction buttons as this room's phones have them; only a no-TV phone gets the stamps. */
export function GalleryReactions({ room }: { room: PlayerRoomView }) {
  if (room.game?.canReact !== true) return null;
  const bar = <ReactionBar onReact={ignoreReaction} />;
  return room.sharedScreen ? bar : <FullReactions room={room}>{bar}</FullReactions>;
}

const CATALOG = LANDING_GAMES.map(({ id, name, blurb }) => makeGame({ id, name, blurb }));

const JOINER = makePlayer({ id: "joiner", name: "Maximilianus", avatar: "robot", waitingForNextGame: true });

/** The TV's room as the joiner's phone gets it: the host view becomes the stage. */
function joinerRoom({ room, view }: HostCase, games: GameSummary[]): PlayerRoomView {
  return {
    ...room,
    role: "player",
    you: JOINER.id,
    // A game's own fixtures leave the catalog out; the waiting screen names the game from it.
    games,
    players: [...room.players, JOINER],
    game: room.game === null ? null : { ...room.game, view: null, stage: view },
  };
}

function TvReactions({ source, clock }: { source: HostCase; clock: ServerClock }) {
  const Ui = gameUiFor(source.gameId);
  if (Ui === null) return null;
  const { deadline, timerStartedAt } = timingOf(source.room);
  return (
    <FullReactions room={source.room}>
      <Ui.Host view={source.view} room={source.room} deadline={deadline} timerStartedAt={timerStartedAt} clock={clock} />
    </FullReactions>
  );
}

function hostCase(spec: LiveScreenSpec): HostCase | null {
  for (const each of SCREENS) {
    if (each.kind === "game" && each.surface === "host" && each.gameId === spec.gameId && each.label === spec.from) {
      return each;
    }
  }
  return null;
}

export function LiveScreen({ spec }: { spec: LiveScreenSpec }) {
  const { t } = useLocale();
  const source = hostCase(spec);
  if (source === null) return null;
  // Frozen at the end of the phase, not its start: a reveal builds up, and the finished one is
  // the fullest screen it draws.
  const { anchor, deadline } = timingOf(source.room);
  const clock = { now: () => deadline ?? anchor };
  if (spec.surface === "host") return <TvReactions source={source} clock={clock} />;
  const room = joinerRoom(source, withLocalizedGames(t, { games: CATALOG }).games);
  return (
    <>
      <PhoneWaiting view={room} clock={clock} />
      <GalleryReactions room={room} />
    </>
  );
}
