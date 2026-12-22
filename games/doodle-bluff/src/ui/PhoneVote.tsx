// The vote phase: everyone but the artist picks which title is real, while the artist picks a
// favourite from the fakes (it pays nothing and nobody waits for it). Follows Real or Nah's
// vote-phase shape (games/real-or-nah/src/ui/Phone.tsx).
import { useState } from "react";
import type { CSSProperties } from "react";
import type { ServerClock } from "@opg/ui";
import { Button, Card, DoodleView, Icon, PRESSABLE_CLASS } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { DoodleAction, DoodleArtistPick, DoodlePlayerOption, DoodlePlayerView } from "../state";
import { ControlsMarker } from "./common";

export interface PhoneVoteProps {
  view: DoodlePlayerView;
  clock: ServerClock;
  send: (action: DoodleAction) => void;
}

function DrawingCard({ view, clock, t }: { view: DoodlePlayerView; clock: ServerClock; t: Dictionary }) {
  if (view.doodle === null) return null;
  const label = view.isArtist ? t.doodleBluff.yourDrawingLabel : t.doodleBluff.drawingBeingVotedLabel;
  return (
    <Card style={{ padding: 10, alignSelf: "center" }}>
      <DoodleView doodle={view.doodle} label={label} clock={clock} size={180} />
    </Card>
  );
}

function rowBorder(mine: boolean, selected: boolean): string {
  if (mine) return "3px dashed var(--opg-muted)";
  return selected ? "4px solid var(--opg-ink)" : "3px solid var(--opg-ink)";
}

function rowStyle(mine: boolean, selected: boolean): CSSProperties {
  return {
    minHeight: 52,
    boxSizing: "border-box",
    padding: "0 16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    background: selected ? "var(--opg-highlight-soft)" : "var(--opg-card)",
    border: rowBorder(mine, selected),
    borderRadius: "var(--opg-radius-button)",
    fontFamily: "var(--opg-font-body)",
    fontSize: 19,
    fontWeight: 700,
    color: "var(--opg-ink)",
    textAlign: "start",
    cursor: mine ? "not-allowed" : "pointer",
  };
}

function RowMark({ mine, selected }: { mine: boolean; selected: boolean }) {
  if (mine) return <Icon name="pencil" size={18} color="var(--opg-ink-secondary)" />;
  if (selected) return <Icon name="check" size={26} color="var(--opg-marker)" />;
  return null;
}

function VoteRow({ option, selected, onSelect }: { option: DoodlePlayerOption; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      disabled={option.mine}
      aria-pressed={option.mine ? undefined : selected}
      className={PRESSABLE_CLASS}
      onClick={option.mine ? undefined : onSelect}
      style={rowStyle(option.mine, selected)}
    >
      <div style={{ opacity: option.mine ? 0.45 : 1 }}>{option.text}</div>
      <RowMark mine={option.mine} selected={selected} />
    </button>
  );
}

interface VoteFormProps {
  heading: string;
  hint: string;
  options: readonly DoodlePlayerOption[];
  onLockIn: (optionId: string) => void;
  t: Dictionary;
}

/** Tap a title, then lock it in. The voters' ballot and the artist's favourite are the same form. */
function VoteForm({ heading, hint, options, onLockIn, t }: VoteFormProps) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <>
      <ControlsMarker size={26}>{heading}</ControlsMarker>
      <div style={{ fontSize: 16, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>{hint}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {options.map((option) => (
          <VoteRow key={option.id} option={option} selected={selected === option.id} onSelect={() => setSelected(option.id)} />
        ))}
      </div>
      <Button
        fullWidth
        disabled={selected === null}
        onClick={() => {
          if (selected !== null) onLockIn(selected);
        }}
        style={{ marginTop: "auto" }}
      >
        <Icon name="check" size={22} />
        {t.doodleBluff.lockIn}
      </Button>
    </>
  );
}

function VoteLocked({ t }: { t: Dictionary }) {
  return (
    <Card
      variant="M"
      style={{ padding: "24px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}
    >
      <Icon name="check" size={40} color="var(--opg-marker)" />
      <ControlsMarker size={30}>{t.doodleBluff.voteLockedIn}</ControlsMarker>
      <div style={{ fontSize: 18, fontWeight: 700 }}>{t.doodleBluff.holdTightForReveal}</div>
    </Card>
  );
}

function FavouriteLocked({ text, t }: { text: string; t: Dictionary }) {
  return (
    <Card
      variant="M"
      style={{ padding: "24px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}
    >
      <Icon name="check" size={40} color="var(--opg-marker)" />
      <ControlsMarker size={30}>{t.doodleBluff.artistPickLockedIn}</ControlsMarker>
      <div dir="auto" style={{ maxWidth: "100%", fontSize: 21, fontWeight: 700, overflowWrap: "anywhere" }}>{text}</div>
      <div style={{ fontSize: 18 }}>{t.doodleBluff.artistPickSecret}</div>
    </Card>
  );
}

function ArtistPick({ pick, send, t }: { pick: DoodleArtistPick; send: (action: DoodleAction) => void; t: Dictionary }) {
  const picked = pick.options.find((option) => option.id === pick.pickedId);
  if (picked !== undefined) return <FavouriteLocked text={picked.text} t={t} />;
  return (
    <VoteForm
      heading={t.doodleBluff.artistPickHeading}
      hint={t.doodleBluff.artistPickHint}
      options={pick.options.map(({ id, text }) => ({ id, text, mine: false }))}
      onLockIn={(optionId) => send({ type: "artist-pick", optionId })}
      t={t}
    />
  );
}

/** With no fakes to choose from, the artist just waits. */
function Artist({ view, send, t }: { view: DoodlePlayerView; send: (action: DoodleAction) => void; t: Dictionary }) {
  const pick = view.artistPick ?? null;
  return pick === null ? <ArtistSpectator t={t} /> : <ArtistPick pick={pick} send={send} t={t} />;
}

function ArtistSpectator({ t }: { t: Dictionary }) {
  return (
    <Card
      variant="M"
      style={{ padding: "24px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}
    >
      <Icon name="eye-off" size={40} color="var(--opg-ink-secondary)" />
      <ControlsMarker size={30}>{t.doodleBluff.noPeekingOwnTitle}</ControlsMarker>
      <div style={{ fontSize: 18, fontWeight: 700 }}>{t.doodleBluff.roomIsVoting}</div>
    </Card>
  );
}

export function PhoneVote({ view, clock, send }: PhoneVoteProps) {
  const { t } = useLocale();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, flexGrow: 1 }}>
      <DrawingCard view={view} clock={clock} t={t} />
      {view.isArtist ? <Artist view={view} send={send} t={t} /> : <NonArtist view={view} send={send} t={t} />}
    </div>
  );
}

function NonArtist({ view, send, t }: { view: DoodlePlayerView; send: (action: DoodleAction) => void; t: Dictionary }) {
  if (view.myVote !== null) return <VoteLocked t={t} />;
  return (
    <VoteForm
      heading={t.doodleBluff.whichIsReal}
      hint={t.doodleBluff.pickOneNotYourOwn}
      options={view.options ?? []}
      onLockIn={(optionId) => send({ type: "vote", optionId })}
      t={t}
    />
  );
}
