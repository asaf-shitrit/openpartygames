// Handed in: what you sent and who has it now, who the room is waiting for, and what comes next.
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Card, Icon, Marker, Tape } from "@opg/ui";
import type { IconName, ServerClock } from "@opg/ui";
import { format, pickPluralByCount, useLocale } from "@opg/i18n";
import type { SketchPlayerView } from "../state";
import { isLastRound, linkLabel, nameOf, nextUpOf, statusLabel } from "./common";
import { BOTTOM, COLUMN, drawingWidth } from "./phone-body";
import type { BodyProps } from "./phone-body";
import { NoteBar, SectionLabel } from "./phone-pieces";
import { DrawingFrame, PlayerAvatar } from "./pieces";

/** Up to this many get a row each with what they are doing; a longer list packs two to a line. */
const MOST_ROWS = 3;

/** The link itself: a small copy of your drawing, or your words. */
function WhatYouSent({ view, players, you, clock }: {
  view: SketchPlayerView;
  players: PlayerSummary[];
  you: PlayerId;
  clock: ServerClock;
}) {
  const { t } = useLocale();
  if (view.myDoodle !== null) {
    const label = linkLabel(t, "drawing", nameOf(players, you, t.common.someone));
    return <DrawingFrame doodle={view.myDoodle} label={label} clock={clock} size={170} width={drawingWidth(170, 110, 600)} tilt={-1} border={3} />;
  }
  if (view.myWords === null || view.myWords === "") return null;
  return (
    <div style={{ maxWidth: "100%", fontSize: 24, fontWeight: 700, lineHeight: 1.25, textAlign: "center", overflowWrap: "anywhere" }}>
      “{view.myWords}”
    </div>
  );
}

function SentCard({ view, room, players, clock }: BodyProps) {
  const { t } = useLocale();
  const name = view.sentToId === null ? null : nameOf(players, view.sentToId, t.common.someone);
  return (
    <Card
      tilt={0.8}
      style={{ marginTop: 10, padding: "26px 18px 18px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}
    >
      <Tape left={30} top={-20} width={150} height={40} />
      <WhatYouSent view={view} players={players} you={room.you} clock={clock} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <Icon name="check" size={30} color="var(--opg-marker)" />
        <Marker size={28} level={1} style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          {name === null ? t.sketchPhone.sent : format(t.sketchPhone.sentTo, { name })}
        </Marker>
      </div>
      {name === null ? null : (
        <div style={{ fontSize: 18, lineHeight: 1.4, textAlign: "center", color: "var(--opg-ink-secondary)" }}>
          {format(t.sketchPhone.inTheirHands, { name })}
        </div>
      )}
    </Card>
  );
}

function WaitingRow({ id, players, working, first }: { id: PlayerId; players: PlayerSummary[]; working: string | null; first: boolean }) {
  const { t } = useLocale();
  return (
    <div
      style={{
        minHeight: 48,
        display: "flex",
        alignItems: "center",
        gap: 10,
        borderTop: first ? undefined : "2px dashed var(--opg-muted)",
      }}
    >
      <PlayerAvatar id={id} players={players} size={32} />
      <div style={{ flex: "1 1 0", minWidth: 0, fontSize: 18, fontWeight: 700, overflowWrap: "anywhere" }}>
        {nameOf(players, id, t.common.someone)}
      </div>
      <div style={{ fontSize: 16, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>{working}</div>
    </div>
  );
}

function WaitingPair({ id, players }: { id: PlayerId; players: PlayerSummary[] }) {
  const { t } = useLocale();
  return (
    <div style={{ flex: "1 1 40%", minWidth: 0, minHeight: 36, display: "flex", alignItems: "center", gap: 8 }}>
      <PlayerAvatar id={id} players={players} size={28} />
      <div style={{ minWidth: 0, fontSize: 16, fontWeight: 700, overflowWrap: "anywhere" }}>{nameOf(players, id, t.common.someone)}</div>
    </div>
  );
}

function WaitingList({ ids, view, players }: { ids: readonly PlayerId[]; view: SketchPlayerView; players: PlayerSummary[] }) {
  const { t } = useLocale();
  if (ids.length > MOST_ROWS) {
    return (
      <Card variant="M" style={{ padding: "8px 14px", display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
        {ids.map((id) => (
          <WaitingPair key={id} id={id} players={players} />
        ))}
      </Card>
    );
  }
  return (
    <Card variant="M" style={{ padding: "0 14px" }}>
      {ids.map((id, index) => (
        <WaitingRow key={id} id={id} players={players} working={statusLabel(t, view.phase)} first={index === 0} />
      ))}
    </Card>
  );
}

/** Drawing next, describing next, or watching. */
function nextUpIcon(view: SketchPlayerView): IconName {
  if (isLastRound(view)) return "arrow-right";
  return view.myKind === "drawing" ? "lines" : "pencil";
}

export function SentStage(props: BodyProps) {
  const { view, players } = props;
  const { t } = useLocale();
  const waiting = view.playerIds.filter((id) => !view.doneIds.includes(id));
  return (
    <div style={COLUMN}>
      <SentCard {...props} />
      {waiting.length === 0 ? null : (
        <>
          <SectionLabel>
            {format(pickPluralByCount(waiting.length, t.sketchPhone.waitingForMore), { count: waiting.length })}
          </SectionLabel>
          <WaitingList ids={waiting} view={view} players={players} />
        </>
      )}
      <div style={BOTTOM}>
        <NoteBar icon={<Icon name={nextUpIcon(view)} size={28} />}>{nextUpOf(t, view)}</NoteBar>
      </div>
    </div>
  );
}
