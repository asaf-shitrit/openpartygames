// design/Main.dc.html — TV lobby with the room code, QR and joined players.
import { useEffect, useMemo, useRef, useState } from "react";
import type { HostRoomView, PlayerSummary } from "@opg/protocol";
import { MAX_PLAYERS } from "@opg/protocol";
import {
  Avatar,
  Card,
  HeaderChip,
  Highlight,
  Icon,
  Marker,
  Tally,
  Tape,
  TvHeader,
  playFx,
  useArrivals,
  useCue,
  useReducedMotion,
} from "@opg/ui";
import { format, pickPluralByCount, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { PointArrow, QrCode, ScanArrow, TvPage } from "./shared";
import { ShowOnTvChip } from "./ShowOnTv";
import { fewestPlayers } from "../games";

function SeatBadge({ player, t }: { player: PlayerSummary; t: Dictionary }) {
  if (player.isVip) {
    return (
      <div
        className="opg-marker"
        style={{
          height: 46,
          padding: "0 16px",
          display: "flex",
          alignItems: "center",
          border: "4px solid var(--opg-marker)",
          borderRadius: "var(--opg-radius-button)",
          transform: "rotate(-3deg)",
          fontSize: 28,
          lineHeight: 1,
          color: "var(--opg-marker)",
        }}
      >
        {t.lobby.vip}
      </div>
    );
  }
  if (player.crowns > 0) {
    return <Tally count={player.crowns} size={40} />;
  }
  return null;
}

function Seat({
  player,
  index,
  arrived,
  t,
}: {
  player: PlayerSummary;
  index: number;
  arrived: boolean;
  t: Dictionary;
}) {
  const reduced = useReducedMotion();
  const cue = useCue();
  const seatRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!arrived) return;
    playFx(seatRef.current, "pop", reduced);
    cue("pop");
  }, [arrived, reduced, cue]);
  return (
    <div ref={seatRef}>
      <Card
        variant={index % 2 === 0 ? "M" : "Malt"}
        tilt={[-2, 1.5, -1, 2][index % 4]}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          padding: "18px 10px 16px",
        }}
      >
        <Avatar id={player.avatar} size={124} />
        {/* Eight seats leave ~210px a tile: a 12-letter one-word name breaks inside the word. */}
        <div
          style={{
            maxWidth: "100%",
            fontSize: 38,
            fontWeight: 700,
            lineHeight: 1.1,
            textAlign: "center",
            overflowWrap: "anywhere",
          }}
        >
          {player.name}
        </div>
        <div style={{ height: 46, display: "flex", alignItems: "center" }}>
          <SeatBadge player={player} t={t} />
        </div>
      </Card>
    </div>
  );
}

function OpenSeat({
  variant,
  tilt,
  t,
}: {
  variant: "M" | "Malt";
  tilt: number;
  t: Dictionary;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        minHeight: 270,
        border: "4px dashed var(--opg-muted)",
        borderRadius:
          variant === "M" ? "var(--opg-radius-m)" : "var(--opg-radius-m-alt)",
        transform: `rotate(${tilt}deg)`,
        color: "var(--opg-ink-secondary)",
      }}
    >
      <Icon name="plus" size={56} color="var(--opg-ink-secondary)" />
      <div style={{ fontSize: 32, fontWeight: 700 }}>{t.lobby.openSeat}</div>
    </div>
  );
}

function QrBlock({ joinUrl, t }: { joinUrl: string; t: Dictionary }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
      <div
        style={{
          width: 200,
          height: 200,
          padding: 18,
          background: "var(--opg-card)",
          border: "4px solid var(--opg-ink)",
          borderRadius: "22px 8px 20px 10px / 10px 20px 8px 22px",
        }}
      >
        <QrCode value={joinUrl} size={156} />
      </div>
      <ScanArrow />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 22 }}>
        <div
          className="opg-marker"
          style={{
            fontSize: 46,
            lineHeight: 1.1,
            color: "var(--opg-marker)",
            transform: "rotate(-4deg)",
          }}
        >
          {t.lobby.scanMe}
        </div>
        <CopyInviteLink joinUrl={joinUrl} t={t} />
      </div>
    </div>
  );
}

/**
 * Friends who are not in the room yet cannot scan the TV, so the host can paste the link into a
 * group chat instead. A blocked clipboard leaves the label as it was: the QR and code still work.
 */
function CopyInviteLink({ joinUrl, t }: { joinUrl: string; t: Dictionary }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard
      .writeText(joinUrl)
      .then(() => setCopied(true))
      .catch(ignoreBlockedClipboard);
  };
  return (
    <HeaderChip
      icon={copied ? "check" : "link"}
      label={copied ? t.picker.linkCopied : t.lobby.copyInviteLink}
      onClick={copy}
      height={64}
    />
  );
}

function ignoreBlockedClipboard() {
  // Nothing to tell the host: the QR code and the room code are right beside the button.
}

function RoomCodeBlock({ code, t }: { code: string; t: Dictionary }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div
        style={{
          fontSize: 28,
          fontWeight: 700,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: "var(--opg-ink-secondary)",
        }}
      >
        {t.join.roomCodeLabel}
      </div>
      <Highlight style={{ alignSelf: "flex-start", padding: "0 18px" }}>
        <Marker size={176} style={{ lineHeight: 1.05, letterSpacing: "0.06em" }}>
          {code}
        </Marker>
      </Highlight>
    </div>
  );
}

function JoinPanel({
  code,
  joinUrl,
  t,
}: {
  code: string;
  joinUrl: string;
  t: Dictionary;
}) {
  return (
    <Card
      variant="L"
      tilt={-1}
      style={{
        marginTop: 18,
        padding: "50px 56px 44px",
        display: "flex",
        flexDirection: "column",
        gap: 22,
      }}
    >
      <Tape left={280} top={-26} width={200} height={50} rotate={-3} />
      <Marker level={1} size={56} style={{ lineHeight: 1.15 }}>
        {t.lobby.grabYourPhone}
      </Marker>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ fontSize: 36, lineHeight: 1.2 }}>{t.lobby.goTo}</div>
        <div style={{ fontSize: 50, fontWeight: 700, lineHeight: 1.1 }}>
          {window.location.host}
        </div>
      </div>
      <RoomCodeBlock code={code} t={t} />
      <QrBlock joinUrl={joinUrl} t={t} />
    </Card>
  );
}

function SeatGrid({
  players,
  emptySeats,
  t,
}: {
  players: PlayerSummary[];
  emptySeats: number;
  t: Dictionary;
}) {
  const playerIds = useMemo(() => players.map((player) => player.id), [
    players,
  ]);
  const arrivals = useArrivals(playerIds);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
        }}
      >
        <Marker level={2} size={76}>{t.lobby.whosHereTv}</Marker>
        <div style={{ fontSize: 38, fontWeight: 700 }}>
          {format(t.lobby.playersOfMax, { count: players.length, max: MAX_PLAYERS })}
        </div>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 28,
        }}
      >
        {players.map((player, index) => (
          <Seat
            key={player.id}
            player={player}
            index={index}
            arrived={arrivals.includes(player.id)}
            t={t}
          />
        ))}
        {Array.from({ length: emptySeats }, (_, i) => (
          <OpenSeat
            key={`open-${i}`}
            variant={i % 2 === 0 ? "M" : "Malt"}
            tilt={i % 2 === 0 ? -1 : 1.5}
            t={t}
          />
        ))}
      </div>
    </div>
  );
}

function FooterMessage({
  vip,
  missing,
  minPlayers,
  t,
}: {
  vip: PlayerSummary | null;
  missing: number;
  minPlayers: number;
  t: Dictionary;
}) {
  if (!vip) return <div>{format(t.lobby.waitingForFirst, { min: minPlayers })}</div>;
  if (missing > 0) {
    return (
      <div>{format(pickPluralByCount(missing, t.lobby.morePhonesToPlay), { count: missing })}</div>
    );
  }
  return <PickNow vip={vip} t={t} />;
}

/**
 * Enough phones are in, so the only thing between the room and a game is the VIP's phone. Rooms
 * stalled here with nobody sure who was meant to start, so the TV says it by name, in the
 * biggest words on the screen.
 */
function PickNow({ vip, t }: { vip: PlayerSummary; t: Dictionary }) {
  return (
    <Marker size={60} style={{ lineHeight: 1.2 }}>
      <Highlight style={{ padding: "0 10px", unicodeBidi: "isolate" }}>{vip.name}</Highlight>
      {t.lobby.vipPickNow}
    </Marker>
  );
}

function LobbyFooter({
  vip,
  playerCount,
  minPlayers,
  t,
}: {
  vip: PlayerSummary | null;
  playerCount: number;
  minPlayers: number;
  t: Dictionary;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        fontSize: 38,
        fontWeight: 700,
      }}
    >
      <PointArrow />
      <FooterMessage
        vip={vip}
        missing={Math.max(0, minPlayers - playerCount)}
        minPlayers={minPlayers}
        t={t}
      />
    </div>
  );
}

export function TvLobby({ view }: { view: HostRoomView }) {
  const { t } = useLocale();
  const joinUrl = `${window.location.origin}/${view.code}`;
  const emptySeats = Math.max(0, MAX_PLAYERS - view.players.length);
  const vip = view.players.find((p) => p.id === view.vipId) ?? null;

  return (
    <TvPage>
      <TvHeader variant="brand" actions={<ShowOnTvChip />} />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "760px minmax(0, 1fr)",
          gap: 64,
          flexGrow: 1,
          alignItems: "start",
        }}
      >
        <JoinPanel code={view.code} joinUrl={joinUrl} t={t} />

        <SeatGrid players={view.players} emptySeats={emptySeats} t={t} />
      </div>

      <LobbyFooter
        vip={vip}
        playerCount={view.players.length}
        minPlayers={fewestPlayers(view.games)}
        t={t}
      />
    </TvPage>
  );
}
