// The notebook pieces both surfaces build Sketch Phone's screens from: a highlighted heading, a
// framed drawing, a sheet of notebook paper with somebody's words, and rows of avatars.
import type { CSSProperties, ReactNode } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type { Doodle } from "@opg/sdk";
import { Avatar, Card, DoodleView, Highlight, Icon, LinedCard, Marker, Stamp, Tape } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { SketchLinkView } from "../state";
import { avatarOf, linkLabel, nameOf } from "./common";

/** The pad's own weight, 4px on a 320px page, kept in proportion on a bigger or smaller one. */
const LINE_PER_PX = 4 / 320;
const THINNEST_LINE = 2;

export function TaskHeading({ children, size }: { children: ReactNode; size: number }) {
  return (
    <Marker size={size} level={1} style={{ maxWidth: "100%" }}>
      <Highlight>{children}</Highlight>
    </Marker>
  );
}

export function PlayerAvatar({ id, players, size }: { id: PlayerId; players: readonly PlayerSummary[]; size: number }) {
  const { t } = useLocale();
  const name = nameOf(players, id, t.common.someone);
  return <Avatar id={avatarOf(players, id)} size={size} alt={format(t.sketchPhone.avatarAlt, { name })} />;
}

interface LinkNameProps {
  link: Pick<SketchLinkView, "kind" | "authorId">;
  players: readonly PlayerSummary[];
  avatar: number;
  fontSize: number;
  color?: string;
  /** The viewer: their own link reads "Sam (you)" instead of "Sam's words". */
  you?: PlayerId;
}

/** Whose link it is: "Leo's drawing", beside Leo. */
export function LinkName({ link, players, avatar, fontSize, color, you }: LinkNameProps) {
  const { t } = useLocale();
  const name = nameOf(players, link.authorId, t.common.someone);
  const label =
    link.authorId === you ? format(t.sketchPhone.nameYou, { name }) : linkLabel(t, link.kind, name);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: Math.round(avatar / 4), minWidth: 0 }}>
      <PlayerAvatar id={link.authorId} players={players} size={avatar} />
      <div style={{ minWidth: 0, fontSize, fontWeight: 700, color, overflowWrap: "anywhere" }}>{label}</div>
    </div>
  );
}

export interface DrawingFrameProps {
  doodle: Doodle;
  label: string;
  clock: ServerClock;
  /** The side it would like, px. */
  size: number;
  /** A CSS width for a frame that gives way on a short phone. Defaults to `size`. */
  width?: string;
  tilt?: number;
  border?: number;
}

/** A drawing on its own white page. */
export function DrawingFrame({ doodle, label, clock, size, width, tilt, border = 4 }: DrawingFrameProps) {
  return (
    <Card
      variant="M"
      tilt={tilt}
      style={{
        width: width ?? size,
        maxWidth: "100%",
        flexShrink: 0,
        aspectRatio: "1 / 1",
        border: `${border}px solid var(--opg-ink)`,
        overflow: "hidden",
      }}
    >
      <DoodleView
        doodle={doodle}
        label={label}
        clock={clock}
        size={size}
        lineWidth={Math.max(THINNEST_LINE, size * LINE_PER_PX)}
        style={{ display: "block", width: "100%" }}
      />
    </Card>
  );
}

/** A drawing taped to the page. */
export function TapedDrawing({ tape, ...frame }: DrawingFrameProps & { tape: { width: number; height: number } }) {
  return (
    <div style={{ position: "relative", display: "flex", justifyContent: "center", maxWidth: "100%" }}>
      <DrawingFrame {...frame} />
      <Tape
        left={`calc(50% - ${tape.width / 2}px)`}
        top={-tape.height / 2}
        width={tape.width}
        height={tape.height}
      />
    </div>
  );
}

/** Words on a sheet of notebook paper. */
export function WordsSheet({
  children,
  text,
  fontSize,
  ruleGap,
  tilt,
  style,
}: {
  /** Above the words: whose they are. */
  children?: ReactNode;
  text: string | null;
  fontSize: number;
  ruleGap?: number;
  tilt?: number;
  style?: CSSProperties;
}) {
  return (
    <LinedCard tilt={tilt} ruleGap={ruleGap} style={{ display: "flex", flexDirection: "column", ...style }}>
      {children}
      <div style={{ fontSize, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" }}>{text}</div>
    </LinedCard>
  );
}

/** "Favourite!" stamped across the top edge of the card it sits in. */
export function FavouriteStamp({ size, lift, level }: { size: number; lift: number; level?: 1 }) {
  const { t } = useLocale();
  return (
    <div style={{ alignSelf: "stretch", containerType: "inline-size", marginTop: -lift, display: "flex", justifyContent: "center" }}>
      <Stamp
        size={size}
        level={level}
        style={{
          background: "var(--opg-card)",
          border: `${Math.max(4, Math.round(size / 13))}px solid var(--opg-marker)`,
          // Full size on any card at normal text; on a card made narrow by 200% text it shrinks
          // with the card, since the one word cannot wrap.
          fontSize: `min(${size}px, 20cqi)`,
        }}
      >
        {t.sketchPhone.favourite}
      </Stamp>
    </div>
  );
}

/** The faces of everyone in `ids`, in a row. */
export function Faces({ ids, players, size }: { ids: readonly PlayerId[]; players: readonly PlayerSummary[]; size: number }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: Math.round(size / 6) }}>
      {ids.map((id) => (
        <PlayerAvatar key={id} id={id} players={players} size={size} />
      ))}
    </div>
  );
}

function Tick({ size, stacked }: { size: number; stacked: boolean }) {
  if (!stacked) return <Icon name="check" size={size} color="var(--opg-done)" />;
  return (
    <span
      style={{
        position: "absolute",
        insetInlineEnd: -3,
        bottom: -3,
        display: "flex",
        padding: 2,
        borderRadius: "50%",
        background: "var(--opg-done)",
      }}
    >
      <Icon name="check" size={size} strokeWidth={4} color="var(--opg-card)" />
    </span>
  );
}

/** The whole table, with a tick by everyone who has finished; the rest are faded. */
export function TickedFaces({
  ids,
  doneIds,
  players,
  size,
  tick,
  stacked = false,
}: {
  ids: readonly PlayerId[];
  doneIds: readonly PlayerId[];
  players: readonly PlayerSummary[];
  size: number;
  tick: number;
  /** Put the tick on the corner of the face instead of beside it, where the row is short of room. */
  stacked?: boolean;
}) {
  return (
    <>
      {ids.map((id) => {
        const done = doneIds.includes(id);
        return (
          <span
            key={id}
            style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 2, opacity: done ? 1 : 0.45 }}
          >
            <PlayerAvatar id={id} players={players} size={size} />
            {done ? <Tick size={tick} stacked={stacked} /> : null}
          </span>
        );
      })}
    </>
  );
}
