// design/TVGamePicker.dc.html — lobby pick screen (brand header + Room chip).
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import type {
  AvatarId,
  GameSummary,
  HostRoomView,
  PackSummary,
  PlayerSummary,
  Rating,
} from "@opg/protocol";
import {
  Avatar,
  Card,
  Chip,
  Highlight,
  Icon,
  Marker,
  Stamp,
  Switch,
  TvHeader,
  playFx,
  useCue,
  useReducedMotion,
} from "@opg/ui";
import type { CardProps } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { GameIcon, takesWholeRow } from "../games";
import { cardDensity } from "./card-density";
import type { CardDensity } from "./card-density";
import { TvPage } from "./shared";
import { formatPlayerCount } from "./PhoneVipControls";

function ratingLabel(t: Dictionary, rating: Rating): string {
  if (rating === "adult") return t.picker.ratingAdult;
  if (rating === "teen") return t.picker.ratingTeen;
  return t.picker.ratingFamily;
}

interface PickedState {
  previous: string;
  justPicked: string | null;
}

/** The game id that just became selected, or null on mount and on every unchanged render. */
function useJustPicked(selectedGameId: string): string | null {
  const [state, setState] = useState<PickedState>(() => ({
    previous: selectedGameId,
    justPicked: null,
  }));
  if (state.previous !== selectedGameId) {
    setState({ previous: selectedGameId, justPicked: selectedGameId });
    return selectedGameId;
  }
  return state.justPicked;
}

type CardLook = Pick<CardProps, "variant" | "tilt" | "background">;

/** The highlighted look for the picked game, the quiet one for the rest. */
function cardLook(selected: boolean): CardLook {
  if (selected) {
    return { variant: "L", tilt: -1, background: "var(--opg-highlight-soft)" };
  }
  return { variant: "Malt", tilt: 1 };
}

/**
 * Two columns, whatever the count. From three games on, the icon sits beside the name so that
 * every row fits the 700px the stage leaves for them.
 */
interface CardMetrics {
  gridGap: number;
  padding: string;
  gap: number;
  icon: number;
  name: number;
  /** Null leaves the description off the card; the packs panel shows the picked game's. */
  blurb: number | null;
  blurbLineHeight: number;
  meta: number;
  stamp: number;
  /** Where the stamp sits: clear in the roomy card's corner, across the dense card's edge. */
  stampTop: number;
  /** Shares out the height the rows leave over, so a short list does not huddle at the top. */
  fillRows: boolean;
}

const CARD_METRICS = {
  wide: {
    gridGap: 40,
    padding: "32px 32px 34px",
    gap: 14,
    icon: 120,
    name: 64,
    blurb: 34,
    blurbLineHeight: 1.3,
    meta: 30,
    stamp: 38,
    stampTop: 22,
    fillRows: false,
  },
  dense: {
    gridGap: 18,
    padding: "14px 22px 14px",
    gap: 4,
    icon: 56,
    name: 40,
    blurb: 28,
    blurbLineHeight: 1.3,
    meta: 28,
    stamp: 28,
    // Stamped over the border: inside the card it would cover the end of a long name.
    stampTop: -26,
    fillRows: false,
  },
  snug: {
    gridGap: 14,
    padding: "10px 22px",
    gap: 2,
    icon: 44,
    name: 36,
    blurb: 28,
    blurbLineHeight: 1.2,
    meta: 28,
    stamp: 28,
    stampTop: -30,
    fillRows: true,
  },
  compact: {
    gridGap: 14,
    padding: "10px 22px",
    gap: 4,
    icon: 52,
    name: 36,
    blurb: null,
    blurbLineHeight: 1.3,
    meta: 28,
    stamp: 28,
    stampTop: -30,
    fillRows: true,
  },
} satisfies Record<CardDensity, CardMetrics>;

const ICON_BESIDE_NAME: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };

const TITLE_STYLE = {
  wide: { display: "flex", flexDirection: "column", gap: 14 },
  dense: ICON_BESIDE_NAME,
  snug: ICON_BESIDE_NAME,
  compact: ICON_BESIDE_NAME,
} satisfies Record<CardDensity, CSSProperties>;

function UnavailableNote({ t, size }: { t: Dictionary; size: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: size, fontWeight: 700 }}>
      <Icon name="cards" size={size} />
      <span>{t.picker.noContentInLanguage}</span>
    </div>
  );
}

function PickedStamp({ t, metrics }: { t: Dictionary; metrics: CardMetrics }) {
  return (
    <Stamp
      size={metrics.stamp}
      tilt={6}
      style={{
        position: "absolute",
        insetInlineEnd: 22,
        top: metrics.stampTop,
        // Opaque, so the border it is stamped across does not strike the word through.
        background: "var(--opg-highlight-soft)",
      }}
    >
      <Icon name="check" size={metrics.stamp - 4} />
      <span>{t.picker.picked}</span>
    </Stamp>
  );
}

function GameCard({
  t,
  game,
  selected,
  justPicked,
  density,
  wholeRow,
}: {
  t: Dictionary;
  game: GameSummary;
  selected: boolean;
  justPicked: boolean;
  density: CardDensity;
  wholeRow: boolean;
}) {
  const reduced = useReducedMotion();
  const cue = useCue();
  const cardRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!justPicked) return;
    playFx(cardRef.current, "pop", reduced);
    cue("tape");
  }, [justPicked, reduced, cue]);
  const metrics = CARD_METRICS[density];
  const unavailable = !game.hasContentInLanguage;
  return (
    <div
      ref={cardRef}
      data-unavailable={unavailable ? "" : undefined}
      style={{
        gridColumn: wholeRow ? "1 / -1" : undefined,
        opacity: unavailable ? 0.55 : undefined,
        // A grid of one, so the card grows with its row.
        display: metrics.fillRows ? "grid" : undefined,
      }}
    >
      <Card
        {...cardLook(selected)}
        style={{
          padding: metrics.padding,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: metrics.gap,
        }}
      >
        {selected ? <PickedStamp t={t} metrics={metrics} /> : null}
        <div style={TITLE_STYLE[density]}>
          <GameIcon id={game.id} size={metrics.icon} />
          <Marker size={metrics.name}>{game.name}</Marker>
        </div>
        {metrics.blurb === null ? null : (
          <div style={{ fontSize: metrics.blurb, lineHeight: metrics.blurbLineHeight }}>
            {game.blurb}
          </div>
        )}
        {/* In place of the player range: the card stays one height, and nobody can play it yet. */}
        {unavailable ? (
          <UnavailableNote t={t} size={metrics.meta} />
        ) : (
          <div
            style={{
              fontSize: metrics.meta,
              fontWeight: 700,
              color: "var(--opg-ink-secondary)",
            }}
          >
            {format(t.picker.playersAboutMinutes, {
              min: game.minPlayers,
              max: game.maxPlayers,
              minutes: game.minutes,
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

interface PanelMetrics {
  padding: string;
  gap: number;
  title: number;
  packRow: number;
  packName: number;
}

const PANEL_METRICS: PanelMetrics = {
  padding: "30px 34px",
  gap: 18,
  title: 50,
  packRow: 70,
  packName: 32,
};

/** Tighter, to make room for the picked game's description above the packs. */
const PANEL_WITH_BLURB_METRICS: PanelMetrics = {
  padding: "22px 34px",
  gap: 14,
  title: 40,
  packRow: 62,
  packName: 28,
};

function PackRow({
  t,
  pack,
  metrics,
  last,
}: {
  t: Dictionary;
  pack: PackSummary;
  metrics: PanelMetrics;
  last: boolean;
}) {
  return (
    <div
      style={{
        height: metrics.packRow,
        display: "flex",
        alignItems: "center",
        gap: 16,
        borderBottom: last ? undefined : "2px dashed var(--opg-muted)",
      }}
    >
      <div
        style={{
          flexGrow: 1,
          fontSize: metrics.packName,
          // Two lines of a long name still fit inside the row's dashed rules.
          lineHeight: 1.1,
          fontWeight: 700,
          color: pack.enabled ? "var(--opg-ink)" : "var(--opg-ink-secondary)",
        }}
      >
        {pack.name}
      </div>
      <Chip height={42} fontSize={28} style={{ fontWeight: 700, borderWidth: 3 }}>
        {ratingLabel(t, pack.rating)}
      </Chip>
      {/*
        This is a read-only mirror of the VIP's phone, not a control the host can flip from
        the TV. Passing `disabled` keeps the primitive's dim look and `cursor: not-allowed`
        instead of a live-looking switch that silently does nothing when someone clicks it —
        the previous state, with no `onChange`, still let it be focused and pressed.
      */}
      <Switch
        checked={pack.enabled}
        size={42}
        labelFontSize={28}
        onLabel={t.kit.switch.on}
        offLabel={t.kit.switch.off}
        label={format(t.picker.packAccessibleName, { pack: pack.name })}
        disabled
      />
    </div>
  );
}

interface VipLook {
  avatar: AvatarId | null;
  name: string;
}

function vipLook(t: Dictionary, vip: PlayerSummary | null): VipLook {
  if (!vip) return { avatar: null, name: t.common.someone };
  return { avatar: vip.avatar, name: vip.name };
}

function PickHeader({ t, vip }: { t: Dictionary; vip: PlayerSummary | null }) {
  const { avatar, name } = vipLook(t, vip);
  return (
    // This screen's title is split across two Markers ("Ada" + "is picking a game") so the VIP's
    // name can carry its own highlight styling; a screen reader needs the pair to read as one
    // heading rather than as two, so the real heading tag wraps both instead of either Marker
    // rendering its own.
    <h1
      style={{ margin: 0, display: "flex", alignItems: "center", gap: 22 }}
    >
      <Avatar id={avatar} size={92} />
      <Highlight style={{ padding: "0 12px" }}>
        <Marker size={72}>{name}</Marker>
      </Highlight>
      <Marker size={72}>{t.picker.pickingGame}</Marker>
    </h1>
  );
}

function PacksPanel({
  t,
  packs,
  selectedGame,
  withBlurb,
}: {
  t: Dictionary;
  packs: PackSummary[];
  selectedGame: GameSummary | null;
  /** The cards have no room for descriptions, so the picked game's goes here. */
  withBlurb: boolean;
}) {
  const metrics = withBlurb ? PANEL_WITH_BLURB_METRICS : PANEL_METRICS;
  return (
    <Card
      variant="M"
      style={{
        padding: metrics.padding,
        display: "flex",
        flexDirection: "column",
        gap: metrics.gap,
      }}
    >
      <Marker level={2} size={metrics.title}>
        {selectedGame
          ? format(t.picker.gamePacks, { game: selectedGame.name })
          : t.picker.packs}
      </Marker>
      {withBlurb && selectedGame ? (
        <div style={{ fontSize: 28, lineHeight: 1.3 }}>{selectedGame.blurb}</div>
      ) : null}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {packs.map((pack, index) => (
          <PackRow
            key={pack.id}
            t={t}
            pack={pack}
            metrics={metrics}
            last={index === packs.length - 1}
          />
        ))}
        {packs.length === 0 ? (
          <div
            style={{
              fontSize: 28,
              color: "var(--opg-ink-secondary)",
              padding: "18px 0",
            }}
          >
            {t.picker.noPacksYet}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 12,
          fontSize: 28,
          lineHeight: 1.3,
          color: "var(--opg-ink-secondary)",
        }}
      >
        <Icon
          name="lock"
          size={30}
          color="var(--opg-ink-secondary)"
          style={{ marginTop: 3 }}
        />
        <div>{t.picker.adultPacksNote}</div>
      </div>
    </Card>
  );
}

function PickerFooter({
  t,
  vipName,
  activePlayers,
}: {
  t: Dictionary;
  vipName: string;
  activePlayers: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        fontSize: 34,
        fontWeight: 700,
      }}
    >
      <Icon name="phone" size={36} />
      <div>
        {format(t.picker.startsFromPhone, {
          vip: vipName,
          players: formatPlayerCount(t, activePlayers),
        })}
      </div>
    </div>
  );
}

function pickPlayer(
  players: PlayerSummary[],
  id: string | null,
): PlayerSummary | null {
  return players.find((player) => player.id === id) ?? null;
}

function pickGame(games: GameSummary[], id: string): GameSummary | null {
  return games.find((game) => game.id === id) ?? null;
}

function countActivePlayers(players: PlayerSummary[]): number {
  return players.filter((player) => !player.waitingForNextGame).length;
}

function footerName(t: Dictionary, vip: PlayerSummary | null): string {
  return vip?.name ?? t.picker.theVip;
}

export function TvGamePicker({ view }: { view: HostRoomView }) {
  const { t } = useLocale();
  const vip = pickPlayer(view.players, view.vipId);
  const selectedGame = pickGame(view.games, view.selectedGameId);
  const active = countActivePlayers(view.players);
  const justPicked = useJustPicked(view.selectedGameId);
  const density = cardDensity(view.games.length);
  const metrics = CARD_METRICS[density];

  return (
    <TvPage>
      <TvHeader variant="brand" roomCode={view.code} />

      <PickHeader t={t} vip={vip} />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 660px",
          gap: 56,
          flexGrow: 1,
          alignItems: "start",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: metrics.gridGap,
            paddingTop: 8,
            alignSelf: metrics.fillRows ? "stretch" : "start",
            alignContent: metrics.fillRows ? "stretch" : "start",
          }}
        >
          {view.games.map((game, index) => (
            <GameCard
              key={game.id}
              t={t}
              game={game}
              selected={game.id === view.selectedGameId}
              justPicked={game.id === justPicked}
              density={density}
              wholeRow={takesWholeRow(index, view.games.length)}
            />
          ))}
        </div>

        <PacksPanel
          t={t}
          packs={view.packs}
          selectedGame={selectedGame}
          withBlurb={metrics.blurb === null}
        />
      </div>

      <PickerFooter t={t} vipName={footerName(t, vip)} activePlayers={active} />
    </TvPage>
  );
}
