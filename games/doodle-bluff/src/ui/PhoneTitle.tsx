// The title phase: everyone but the artist writes a believable fake title for the drawing on
// screen; the artist sits tight. Follows Real or Nah's write-phase shape (games/real-or-nah/src/ui/Phone.tsx).
import { useState } from "react";
import type { ServerClock } from "@opg/ui";
import { Button, Card, DoodleView, Highlight, Icon, Tape, TextInput } from "@opg/ui";
import { format, pickPluralByCount, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { ControlsMarker, useStaged } from "./common";
import { lineWidthFor } from "./DrawingSheet";
import { PhoneDrawing } from "./PhoneDrawing";
import { TITLE_MAX_LENGTH, type DoodleAction, type DoodlePlayerView, type DoodleTitleError } from "../state";

function titleErrorText(t: Dictionary, error: DoodleTitleError | null): string | undefined {
  if (error === null) return undefined;
  const errors = {
    truth: t.doodleBluff.titleErrorTruth,
    duplicate: t.doodleBluff.titleErrorDuplicate,
    invalid: t.doodleBluff.titleErrorInvalid,
  } satisfies Record<DoodleTitleError, string>;
  return errors[error];
}

export interface PhoneTitleProps {
  view: DoodlePlayerView;
  clock: ServerClock;
  send: (action: DoodleAction) => void;
}

/** What the title form needs around the drawing, so Submit stays in view at 360x640 and up. */
const FORM_HEIGHT = 432;
/** The room's stage above it, in a no-TV room. */
const STAGE_HEIGHT = 122;
const ARTIST_THUMB = 190;

function DrawingToTitle({ view, clock }: { view: DoodlePlayerView; clock: ServerClock }) {
  const { t } = useLocale();
  const staged = useStaged();
  return (
    <PhoneDrawing doodle={view.doodle} label={t.doodleBluff.drawingToTitleLabel} clock={clock} size={354} min={170} reserve={staged ? FORM_HEIGHT + STAGE_HEIGHT : FORM_HEIGHT} />
  );
}

function WaitingLine({ waiting, t }: { waiting: number; t: Dictionary }) {
  return (
    <>{waiting > 0 ? format(pickPluralByCount(waiting, t.doodleBluff.waitingForMore), { count: waiting }) : t.doodleBluff.everyonesInReadyToVote}</>
  );
}

/** design/PhoneDoodleBluffTitleArtist.dc.html: the artist's own drawing, taped up while the room writes. */
function ArtistWaiting({ view, clock, t }: { view: DoodlePlayerView; clock: ServerClock; t: Dictionary }) {
  const waiting = Math.max(0, view.playerCount - 1 - view.titledCount);
  return (
    <Card
      tilt={0.8}
      style={{ marginTop: 14, padding: "28px 18px 22px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}
    >
      <Tape left={28} top={-20} width={150} height={40} style={{ maxWidth: "60%" }} />
      {view.doodle === null ? null : (
        <DoodleView
          doodle={view.doodle}
          label={t.doodleBluff.yourDrawingLabel}
          clock={clock}
          size={ARTIST_THUMB}
          lineWidth={lineWidthFor(ARTIST_THUMB)}
          style={{ boxSizing: "border-box", background: "var(--opg-paper)", border: "3px solid var(--opg-ink)", borderRadius: "var(--opg-radius-button)" }}
        />
      )}
      <ControlsMarker size={28}>{t.doodleBluff.yourDrawingSitTight}</ControlsMarker>
      <div style={{ fontSize: 18, lineHeight: 1.4, color: "var(--opg-ink-secondary)" }}>{t.doodleBluff.sitTightDetail}</div>
      <div style={{ fontSize: 17, fontWeight: 700 }}>
        <WaitingLine waiting={waiting} t={t} />
      </div>
    </Card>
  );
}

function TitleForm({ view, send, t }: { view: DoodlePlayerView; send: (action: DoodleAction) => void; t: Dictionary }) {
  const [text, setText] = useState("");
  const ready = text.trim().length > 0;
  return (
    <>
      <ControlsMarker size={30} style={{ alignSelf: "flex-start" }}>
        <Highlight style={{ padding: "0 10px" }}>{t.doodleBluff.giveItAGoodLie}</Highlight>
      </ControlsMarker>
      <TextInput
        label={t.doodleBluff.yourTitleLabel}
        value={text}
        onChange={setText}
        maxLength={TITLE_MAX_LENGTH}
        placeholder={t.doodleBluff.raccoonPlaceholder}
        autoComplete="off"
        error={titleErrorText(t, view.titleError)}
        hint={t.doodleBluff.titleHint}
      />
      <Button
        fullWidth
        disabled={!ready}
        onClick={() => {
          if (ready) send({ type: "title", text: text.trim() });
        }}
      >
        {t.doodleBluff.submitTitle}
        <Icon name="arrow-right" size={22} />
      </Button>
    </>
  );
}

function TitleLocked({ view, t }: { view: DoodlePlayerView; t: Dictionary }) {
  const waiting = Math.max(0, view.playerCount - 1 - view.titledCount);
  return (
    <Card
      variant="M"
      style={{ padding: "24px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}
    >
      <Icon name="check" size={40} color="var(--opg-marker)" />
      <ControlsMarker size={30}>{t.doodleBluff.titleLockedIn}</ControlsMarker>
      <div style={{ fontSize: 18, fontWeight: 700 }}>
        <WaitingLine waiting={waiting} t={t} />
      </div>
    </Card>
  );
}

export function PhoneTitle({ view, clock, send }: PhoneTitleProps) {
  const { t } = useLocale();
  if (view.isArtist) return <ArtistWaiting view={view} clock={clock} t={t} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <DrawingToTitle view={view} clock={clock} />
      {view.myTitle === null ? <TitleForm view={view} send={send} t={t} /> : <TitleLocked view={view} t={t} />}
    </div>
  );
}
