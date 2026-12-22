// design/PhoneLobby.dc.html, design/PhoneNoTvLobbyPlayer.dc.html — non-VIP lobby.
import type { GameSummary, PlayerSummary, PlayerRoomView } from "@opg/protocol";
import {
  Avatar,
  Card,
  Chip,
  Highlight,
  Icon,
  Marker,
  PhoneScreen,
  PRESSABLE_CLASS,
  StickyNote,
  Tally,
  Tape,
} from "@opg/ui";
import { format, joinNamesOr, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { GameIcon } from "../games";

export interface PhoneLobbyProps {
  view: PlayerRoomView;
  onChangeAvatar?: () => void;
  onLeave?: () => void;
}

/**
 * A phone that has dropped off the room. The server starts and advances a game on the players
 * it can still reach, so a roster that shows eight names while the room waits on six is a
 * roster that lies. The word carries it — the faded doodle alone would be colour doing the
 * telling — and it sits beside the VIP mark rather than replacing it, because a VIP who has
 * gone quiet is the thing the room most needs to know.
 */
function AwayBadge({ t }: { t: Dictionary }) {
  return (
    <span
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
    </span>
  );
}

function PlayerBadge({ player, t }: { player: PlayerSummary; t: Dictionary }) {
  if (player.isVip) {
    return (
      <div
        className="opg-marker"
        style={{ fontSize: 17, lineHeight: 1, color: "var(--opg-marker-text)" }}
      >
        {t.lobby.vip}
      </div>
    );
  }
  if (player.crowns > 0) return <Tally count={player.crowns} size={22} />;
  return null;
}

function PlayerCell({
  player,
  isYou,
  t,
}: {
  player: PlayerSummary;
  isYou: boolean;
  t: Dictionary;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 2,
        padding: "6px 4px",
        background: isYou ? "var(--opg-highlight-soft)" : undefined,
        borderRadius: "var(--opg-radius-m)",
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      <Avatar id={player.avatar} size={52} faded={!player.connected} />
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
        {isYou ? t.lobby.youSuffix : ""}
      </div>
      <div
        style={{
          minHeight: 22,
          maxWidth: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexWrap: "wrap",
          gap: 3,
        }}
      >
        {player.connected ? null : <AwayBadge t={t} />}
        <PlayerBadge player={player} t={t} />
      </div>
    </div>
  );
}

function ChangeDoodleButton({
  onChangeAvatar,
  t,
}: {
  onChangeAvatar: () => void;
  t: Dictionary;
}) {
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      onClick={onChangeAvatar}
      style={{
        minHeight: 48,
        maxWidth: "100%",
        padding: "8px 14px",
        display: "flex",
        alignItems: "center",
        gap: 8,
        background: "var(--opg-card)",
        border: "4px solid var(--opg-ink)",
        borderRadius: "var(--opg-radius-button)",
        fontSize: 18,
        fontWeight: 700,
      }}
    >
      <Icon name="pencil" size={20} style={{ flexShrink: 0 }} />
      <span style={{ minWidth: 0, overflowWrap: "break-word" }}>
        {t.lobby.changeDoodle}
      </span>
    </button>
  );
}

function findMe(view: PlayerRoomView): PlayerSummary | null {
  return view.players.find((p) => p.id === view.you) ?? null;
}

/** "Who's here" means who the room can still reach — the count the server plays by. */
function connectedCount(players: readonly PlayerSummary[]): number {
  return players.filter((p) => p.connected).length;
}

function findVip(view: PlayerRoomView): PlayerSummary | null {
  return view.players.find((p) => p.id === view.vipId) ?? null;
}

function vipLabel(vip: PlayerSummary | null, t: Dictionary): string {
  return vip?.name ?? t.lobby.theVip;
}

function isVipYou(vip: PlayerSummary | null, you: string): boolean {
  return vip?.id === you;
}

function YouCardTitle({ me, t }: { me: PlayerSummary | null; t: Dictionary }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        rowGap: 4,
        columnGap: 10,
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      <div
        style={{
          fontSize: 30,
          fontWeight: 700,
          lineHeight: 1.1,
          minWidth: 0,
          overflowWrap: "break-word",
        }}
      >
        {me?.name ?? t.lobby.you}
      </div>
      {me && me.crowns > 0 ? <Tally count={me.crowns} size={28} /> : null}
    </div>
  );
}

function YouCard({
  me,
  onChangeAvatar,
  t,
}: {
  me: PlayerSummary | null;
  onChangeAvatar?: () => void;
  t: Dictionary;
}) {
  return (
    <Card
      variant="L"
      tilt={-1}
      style={{
        marginTop: 6,
        padding: 18,
        display: "flex",
        // The doodle keeps its size — it is the player's own face, and shrinking it is not an
        // option — so when the row runs out of room the name and its crowns take the next line
        // rather than a 30px-wide sliver of this one. At phone sizes they still share a line.
        flexWrap: "wrap",
        alignItems: "center",
        gap: 16,
      }}
    >
      <Tape right="11%" top={-18} width="34%" height={36} rotate={-3} />
      <Avatar id={me?.avatar ?? null} size={96} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 8,
          minWidth: 0,
        }}
      >
        <YouCardTitle me={me} t={t} />
        {onChangeAvatar ? (
          <ChangeDoodleButton onChangeAvatar={onChangeAvatar} t={t} />
        ) : null}
      </div>
    </Card>
  );
}

function vipNoteLine(
  t: Dictionary,
  vipName: string,
  isYou: boolean,
  sharedScreen: boolean,
): string {
  if (isYou) return t.lobby.vipYouNote;
  const picks = format(t.lobby.vipPicksNote, { name: vipName });
  if (sharedScreen) return `${picks} ${t.lobby.watchTv}`;
  return picks;
}

function VipNote({
  vipName,
  isYou,
  sharedScreen,
  t,
}: {
  vipName: string;
  isYou: boolean;
  sharedScreen: boolean;
  t: Dictionary;
}) {
  const line = vipNoteLine(t, vipName, isYou, sharedScreen);
  return (
    <StickyNote
      tilt={1}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
      }}
    >
      <Icon name="monitor" size={30} />
      {/* A one-word name at the length limit breaks inside the word, even at 200% text. */}
      <div
        style={{
          minWidth: 0,
          fontSize: 20,
          fontWeight: 700,
          lineHeight: 1.35,
          overflowWrap: "anywhere",
        }}
      >
        {line}
      </div>
    </StickyNote>
  );
}

function selectedGame(view: PlayerRoomView): GameSummary | null {
  return view.games.find((g) => g.id === view.selectedGameId) ?? null;
}

function alternativeNames(view: PlayerRoomView, exceptId: string): string[] {
  return view.games
    .filter((g) => g.noTv && g.id !== exceptId)
    .map((g) => g.name);
}

function escapeLine(t: Dictionary, vipName: string, altNames: string[]): string {
  if (altNames.length === 0) return format(t.lobby.escapeNoAlt, { name: vipName });
  return format(t.lobby.escapeWithAlt, {
    name: vipName,
    names: joinNamesOr(t.common, altNames),
  });
}

function BlockedReason({ t }: { t: Dictionary }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "14px 16px",
        background: "var(--opg-card)",
        border: "4px solid var(--opg-marker)",
        borderRadius: "var(--opg-radius-button)",
      }}
    >
      <Icon name="monitor-off" size={28} color="var(--opg-marker)" />
      <div
        style={{
          fontSize: 20,
          fontWeight: 700,
          color: "var(--opg-marker-text)",
          lineHeight: 1.3,
        }}
      >
        {t.lobby.playsOnSharedScreen}
      </div>
    </div>
  );
}

function GameCard({ game, t }: { game: GameSummary; t: Dictionary }) {
  return (
    <Card
      variant="L"
      tilt={-1}
      style={{
        padding: "18px 18px 20px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          // At 200% text the name takes the whole line; the icon then goes under it.
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <Marker size={34} style={{ lineHeight: 1.1 }}>
          {game.name}
        </Marker>
        <GameIcon id={game.id} size={52} />
      </div>
      <div style={{ fontSize: 19, lineHeight: 1.35 }}>{game.blurb}</div>
      <div
        style={{
          fontSize: 17,
          fontWeight: 700,
          color: "var(--opg-ink-secondary)",
        }}
      >
        {format(t.lobby.playersRange, {
          min: game.minPlayers,
          max: game.maxPlayers,
          minutes: game.minutes,
        })}
      </div>
    </Card>
  );
}

function SelectedGameSection({
  view,
  vipName,
  t,
}: {
  view: PlayerRoomView;
  vipName: string;
  t: Dictionary;
}) {
  const game = selectedGame(view);
  if (!game) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <Marker level={2} size={22} style={{ lineHeight: 1.15 }}>
        {format(t.lobby.picked, { name: vipName })}
      </Marker>
      <GameCard game={game} t={t} />
      {game.noTv ? null : (
        <>
          <BlockedReason t={t} />
          <div
            style={{
              fontSize: 16,
              lineHeight: 1.35,
              color: "var(--opg-ink-secondary)",
            }}
          >
            {escapeLine(t, vipName, alternativeNames(view, game.id))}
          </div>
        </>
      )}
    </div>
  );
}

function LeaveButton({ onLeave, t }: { onLeave: () => void; t: Dictionary }) {
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      onClick={onLeave}
      style={{
        marginTop: "auto",
        alignSelf: "center",
        height: 48,
        padding: "0 12px",
        display: "flex",
        alignItems: "center",
        gap: 8,
        fontSize: 18,
        fontWeight: 700,
        color: "var(--opg-ink-secondary)",
      }}
    >
      <Icon name="kick" size={22} color="var(--opg-ink-secondary)" />
      <span style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>
        {t.lobby.leaveRoom}
      </span>
    </button>
  );
}

function LobbyBody({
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
        display: "grid",
        // Three across on a phone, but chosen from the width rather than fixed at three: a
        // column narrower than this can't hold an avatar beside a name and a crown tally, and
        // at 200% zoom a third of the screen is exactly that. 100px keeps three columns at
        // every phone width the suite measures, and gives them up rather than overflow.
        gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))",
        gap: 10,
      }}
    >
      {players.map((player) => (
        <PlayerCell key={player.id} player={player} isYou={player.id === you} t={t} />
      ))}
    </div>
  );
}

/** "You're in!", with the room code under it, or beside it when this phone is the only screen. */
function LobbyHeader({ view, t }: { view: PlayerRoomView; t: Dictionary }) {
  const room = format(t.lobby.room, { code: view.code });
  return (
    <div
      style={{
        display: "flex",
        flexDirection: view.sharedScreen ? "column" : "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        gap: view.sharedScreen ? 2 : 12,
      }}
    >
      <Highlight style={{ alignSelf: "flex-start", padding: "0 10px" }}>
        <Marker level={1} size={view.sharedScreen ? 40 : 32} style={{ lineHeight: 1.15 }}>
          {t.lobby.youreIn}
        </Marker>
      </Highlight>
      {view.sharedScreen ? (
        <div style={{ fontSize: 17, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>
          {room}
        </div>
      ) : (
        <Chip fontSize={20} style={{ fontWeight: 700 }}>
          {room}
        </Chip>
      )}
    </div>
  );
}

export function PhoneLobby({ view, onChangeAvatar, onLeave }: PhoneLobbyProps) {
  const { t } = useLocale();
  const vip = findVip(view);
  const youCard = <YouCard me={findMe(view)} onChangeAvatar={onChangeAvatar} t={t} />;

  return (
    <PhoneScreen>
      <LobbyHeader view={view} t={t} />

      {view.sharedScreen ? youCard : null}

      <VipNote
        vipName={vipLabel(vip, t)}
        isYou={isVipYou(vip, view.you)}
        sharedScreen={view.sharedScreen}
        t={t}
      />

      {/* With no TV to show it, the picked game leads and your own card follows it. */}
      {view.sharedScreen ? null : (
        <>
          <SelectedGameSection view={view} vipName={vipLabel(vip, t)} t={t} />
          {youCard}
        </>
      )}

      <Marker level={2} size={28} style={{ lineHeight: 1.15 }}>
        {format(t.lobby.whosHere, { count: connectedCount(view.players) })}
      </Marker>

      <LobbyBody players={view.players} you={view.you} t={t} />

      {onLeave ? <LeaveButton onLeave={onLeave} t={t} /> : null}
    </PhoneScreen>
  );
}
