// The clock ran out on a link: says so, and says truthfully what the room did with it. A drawing
// goes on as it stands, because every stroke reached the room as it was drawn. Words only leave
// the phone on "Send it", so an unsent phrase went nowhere, and the chain carries on without it.
import type { Doodle } from "@opg/sdk";
import { Stamp } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { SketchPlayerView } from "../state";
import { isLastRound, linkLabel, nameOf, nextUpOf } from "./common";
import { COLUMN } from "./phone-body";
import type { BodyProps } from "./phone-body";
import { mirrorKey, restoreMirror } from "./PhoneDraw";
import { DrawingFrame } from "./pieces";

/** The drawing that went: the room's copy of a finished one, or else the phone's own. */
function drawingLeft({ view, room, timerStartedAt }: BodyProps): Doodle | null {
  if (view.myDoodle !== null) return view.myDoodle;
  if (view.myKind !== "drawing" || view.myLinkId === null) return null;
  const key = mirrorKey(room.code, view.myLinkId, view.gameStartedAt ?? timerStartedAt);
  const mine = restoreMirror(key, view.myStrokeCount);
  return mine === undefined || mine.s.length === 0 ? null : mine;
}

function outcomeOf(t: Dictionary, view: SketchPlayerView, wentOn: boolean, nameFor: (id: string) => string): string {
  if (!wentOn) return t.sketchPhone.timesUpNothing;
  if (view.sentToId === null) return t.sketchPhone.sent;
  return format(t.sketchPhone.timesUpSent, { name: nameFor(view.sentToId) });
}

function LeftOnThePage({ doodle, label, clock }: { doodle: Doodle | null; label: string; clock: ServerClock }) {
  if (doodle === null) return null;
  return <DrawingFrame doodle={doodle} label={label} clock={clock} size={220} tilt={1} />;
}

export function TimesUpStage(props: BodyProps) {
  const { view, room, players, clock } = props;
  const { t } = useLocale();
  const nameFor = (id: string) => nameOf(players, id, t.common.someone);
  const doodle = drawingLeft(props);
  const wentOn = doodle !== null || view.myStrokeCount > 0;
  return (
    <div style={{ ...COLUMN, alignItems: "center", gap: 18, paddingTop: 24 }}>
      <h1 style={{ margin: 0, fontWeight: 400 }}>
        <Stamp size={40} tilt={-5} style={{ background: "var(--opg-card)" }}>
          {t.sketchPhone.timesUp}
        </Stamp>
      </h1>
      <LeftOnThePage doodle={doodle} label={linkLabel(t, "drawing", nameFor(room.you))} clock={clock} />
      <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.3, textAlign: "center", overflowWrap: "anywhere" }}>
        {outcomeOf(t, view, wentOn, nameFor)}
      </div>
      <div style={{ fontSize: 18, lineHeight: 1.4, textAlign: "center", color: "var(--opg-ink-secondary)" }}>
        {isLastRound(view) ? nextUpOf(t, view) : t.sketchPhone.nextRoundSoon}
      </div>
    </div>
  );
}
