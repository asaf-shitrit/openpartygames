// design/PhoneWaitingNextGame.dc.html — joined mid-game; waits for the next one. While the game
// is on a reveal, design/PhoneWaitingLive.dc.html: the public stage in place of the roster.
import type { ActiveGameView, PlayerSummary, PlayerRoomView } from "@opg/protocol";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import {
  Avatar,
  Card,
  Highlight,
  Marker,
  PhoneScreen,
  phoneRoomCode,
  PhoneStrip,
  StickyNote,
} from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { gameUiFor } from "../games";

function WaitingNote({ t }: { t: Dictionary }) {
  return (
    <StickyNote
      style={{
        margin: "0 6px",
        padding: "14px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>
        {t.status.waitingHeading}
      </div>
      <div style={{ fontSize: 18, lineHeight: 1.3 }}>{t.status.waitingBody}</div>
    </StickyNote>
  );
}

function WaitingPlayerCard({
  player,
  isYou,
  alt,
  t,
}: {
  player: PlayerSummary;
  isYou: boolean;
  alt: boolean;
  t: Dictionary;
}) {
  return (
    <Card
      variant={alt ? "M" : "Malt"}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        padding: "10px 6px 8px",
        borderWidth: 3,
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      <Avatar id={player.avatar} size={48} faded={!player.connected} />
      <div
        style={{
          fontSize: 17,
          fontWeight: 700,
          textAlign: "center",
          lineHeight: 1.15,
          maxWidth: "100%",
          overflowWrap: "anywhere",
        }}
      >
        {player.name}
        {isYou ? t.status.youSuffix : ""}
      </div>
      {/* Same dashed tag the lobby roster uses, so "away" reads the same wherever a phone
          drops off. The word does the work; the faded doodle only seconds it. */}
      {player.connected ? null : (
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            lineHeight: 1.15,
            padding: "0 6px",
            color: "var(--opg-ink-secondary)",
            border: "2px dashed var(--opg-muted)",
            borderRadius: "var(--opg-radius-button)",
          }}
        >
          {t.status.away}
        </div>
      )}
    </Card>
  );
}

function findMe(view: PlayerRoomView): PlayerSummary | null {
  return view.players.find((p) => p.id === view.you) ?? null;
}

/**
 * The count is who is playing, not who has a seat: a phone that has dropped off is marked away
 * in the grid below and left out of this number, the way the server leaves it out of the count
 * that starts and advances a game.
 */
function connectedCount(players: readonly PlayerSummary[]): number {
  return players.filter((p) => p.connected).length;
}

function meName(me: PlayerSummary | null, t: Dictionary): string {
  return me?.name ?? t.status.playerFallback;
}

function meAvatar(me: PlayerSummary | null): PlayerSummary["avatar"] {
  return me?.avatar ?? null;
}

function waitingGameName(view: PlayerRoomView, t: Dictionary): string {
  return (
    view.games.find((g) => g.id === view.game?.id)?.name ?? t.status.gameFallback
  );
}

function WaitingHeader({
  name,
  avatar,
  t,
}: {
  name: string;
  avatar: PlayerSummary["avatar"];
  t: Dictionary;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        marginTop: 8,
      }}
    >
      <Highlight style={{ padding: "0 10px", maxWidth: "100%" }}>
        <Marker
          level={1}
          size={38}
          style={{
            lineHeight: 1.15,
            maxWidth: "100%",
            overflowWrap: "anywhere",
          }}
        >
          {format(t.status.youreIn, { name })}
        </Marker>
      </Highlight>
      <Avatar id={avatar} size={150} />
    </div>
  );
}

function PlayersSection({
  players,
  you,
  t,
}: {
  players: PlayerSummary[];
  you: string;
  t: Dictionary;
}) {
  return (
    <div
      style={{
        marginTop: 8,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ fontSize: 19, fontWeight: 700 }}>
        {format(t.status.whosPlaying, { count: connectedCount(players) })}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 10,
        }}
      >
        {players.map((player, index) => (
          <WaitingPlayerCard
            key={player.id}
            player={player}
            isYou={player.id === you}
            alt={index % 2 === 0}
            t={t}
          />
        ))}
      </div>
    </div>
  );
}

/** Two lines and out of the way: the stage under it is what they came to see. */
function LiveNote({ name, t }: { name: string; t: Dictionary }) {
  return (
    <StickyNote style={{ margin: "0 6px", padding: "10px 14px", display: "flex", flexDirection: "column", gap: 2 }}>
      <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.25, overflowWrap: "anywhere" }}>
        {format(t.status.youreIn, { name })}
      </div>
      <div style={{ fontSize: 17, lineHeight: 1.3 }}>{t.status.waitingLiveBody}</div>
    </StickyNote>
  );
}

/** The running game when it has a stage to show someone who is not in it. */
function watchable(view: PlayerRoomView): ActiveGameView | null {
  return view.game !== null && view.game.stage !== null ? view.game : null;
}

/** The game's public stage: exactly what the shared screen shows, at phone size. */
function LiveStage({ view, game, clock }: { view: PlayerRoomView; game: ActiveGameView; clock: ServerClock }) {
  const Watch = gameUiFor(game.id)?.Watch;
  if (!Watch) return null;
  return (
    <Watch
      view={game.stage}
      room={view}
      deadline={game.deadline}
      timerStartedAt={game.timerStartedAt}
      clock={clock}
    />
  );
}

function WaitingRoster({ view, me, t }: { view: PlayerRoomView; me: PlayerSummary | null; t: Dictionary }) {
  // Under "Who's playing": the people in the game, not you or anyone else waiting to join it.
  const playing = view.players.filter((player) => !player.waitingForNextGame);
  return (
    <>
      <WaitingHeader name={meName(me, t)} avatar={meAvatar(me)} t={t} />

      <WaitingNote t={t} />

      <PlayersSection players={playing} you={view.you} t={t} />
    </>
  );
}

export function PhoneWaiting({ view, clock }: { view: PlayerRoomView; clock: ServerClock }) {
  const { t } = useLocale();
  const me = findMe(view);
  const game = watchable(view);

  return (
    <PhoneScreen>
      <PhoneStrip
        gameName={waitingGameName(view, t)}
        progress={t.status.inProgress}
        roomCode={phoneRoomCode(view)}
      />

      {game === null ? (
        <WaitingRoster view={view} me={me} t={t} />
      ) : (
        <>
          <LiveNote name={meName(me, t)} t={t} />
          <LiveStage view={view} game={game} clock={clock} />
        </>
      )}
    </PhoneScreen>
  );
}
