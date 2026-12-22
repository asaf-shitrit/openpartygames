// The vote phase: everyone but the artist picks which title is real, while the artist picks a
// favourite from the fakes (it pays nothing and nobody waits for it). Follows Real or Nah's
// vote-phase shape (games/real-or-nah/src/ui/Phone.tsx).
import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { ServerClock } from "@opg/ui";
import { Button, Card, Icon, PINNED_BAR_STYLE, PRESSABLE_CLASS, usePinnedBarScrollPadding } from "@opg/ui";
import { useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { DoodleAction, DoodleArtistPick, DoodlePlayerOption, DoodlePlayerView } from "../state";
import { ControlsMarker } from "./common";
import { PhoneDrawing } from "./PhoneDrawing";

export interface PhoneVoteProps {
  view: DoodlePlayerView;
  clock: ServerClock;
  send: (action: DoodleAction) => void;
}

const THUMB = 132;

/** Pinned: eight titles run past a short phone, and Lock in must not be under them. */
const BAR_STYLE: CSSProperties = { ...PINNED_BAR_STYLE, margin: "auto -18px -28px", padding: "10px 18px 20px" };

function drawingLabel(view: DoodlePlayerView, t: Dictionary): string {
  return view.isArtist ? t.doodleBluff.yourDrawingLabel : t.doodleBluff.drawingBeingVotedLabel;
}

function DrawingCard({ view, clock, t }: { view: DoodlePlayerView; clock: ServerClock; t: Dictionary }) {
  return <PhoneDrawing doodle={view.doodle} label={drawingLabel(view, t)} clock={clock} size={220} />;
}

function rowBorder(mine: boolean, selected: boolean): string {
  if (mine) return "3px dashed var(--opg-muted)";
  return selected ? "4px solid var(--opg-ink)" : "3px solid var(--opg-ink)";
}

function rowStyle(mine: boolean, selected: boolean, index: number): CSSProperties {
  return {
    minHeight: 52,
    boxSizing: "border-box",
    padding: "4px 16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    background: selected ? "var(--opg-highlight-soft)" : "var(--opg-card)",
    border: rowBorder(mine, selected),
    borderRadius: index % 2 === 0 ? "var(--opg-radius-button)" : "var(--opg-radius-m-alt)",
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

function VoteRow({ option, index, selected, onSelect }: { option: DoodlePlayerOption; index: number; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      disabled={option.mine}
      aria-pressed={option.mine ? undefined : selected}
      className={PRESSABLE_CLASS}
      onClick={option.mine ? undefined : onSelect}
      style={rowStyle(option.mine, selected, index)}
    >
      <div style={{ opacity: option.mine ? 0.45 : 1 }}>{option.text}</div>
      <RowMark mine={option.mine} selected={selected} />
    </button>
  );
}

interface BallotProps {
  view: DoodlePlayerView;
  clock: ServerClock;
  heading: string;
  hint: string;
  options: readonly DoodlePlayerOption[];
  onLockIn: (optionId: string) => void;
  t: Dictionary;
}

function VoteHeading({ view, clock, heading, hint, t }: Omit<BallotProps, "options" | "onLockIn">) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
      <PhoneDrawing doodle={view.doodle} label={drawingLabel(view, t)} clock={clock} size={THUMB} style={{ flexShrink: 0 }} />
      <div style={{ flex: "1 1 150px", minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <ControlsMarker size={26}>{heading}</ControlsMarker>
        <div style={{ fontSize: 16, lineHeight: 1.35, color: "var(--opg-ink-secondary)" }}>{hint}</div>
      </div>
    </div>
  );
}

/** Tap a title, then lock it in. The voters' ballot and the artist's favourite are the same form. */
function VoteForm({ options, onLockIn, ...top }: BallotProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  usePinnedBarScrollPadding(true, barRef);
  return (
    <>
      <VoteHeading {...top} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {options.map((option, index) => (
          <VoteRow key={option.id} option={option} index={index} selected={selected === option.id} onSelect={() => setSelected(option.id)} />
        ))}
      </div>
      <div ref={barRef} style={BAR_STYLE}>
        <Button
          fullWidth
          disabled={selected === null}
          onClick={() => {
            if (selected !== null) onLockIn(selected);
          }}
        >
          <Icon name="check" size={22} />
          {top.t.doodleBluff.lockIn}
        </Button>
      </div>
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

interface VoterProps extends PhoneVoteProps {
  t: Dictionary;
}

function ArtistPick({ pick, view, clock, send, t }: VoterProps & { pick: DoodleArtistPick }) {
  const picked = pick.options.find((option) => option.id === pick.pickedId);
  if (picked !== undefined) {
    return (
      <>
        <DrawingCard view={view} clock={clock} t={t} />
        <FavouriteLocked text={picked.text} t={t} />
      </>
    );
  }
  return (
    <VoteForm
      view={view}
      clock={clock}
      heading={t.doodleBluff.artistPickHeading}
      hint={t.doodleBluff.artistPickHint}
      options={pick.options.map(({ id, text }) => ({ id, text, mine: false }))}
      onLockIn={(optionId) => send({ type: "artist-pick", optionId })}
      t={t}
    />
  );
}

/** With no fakes to choose from, the artist just waits. */
function Artist(props: VoterProps) {
  const pick = props.view.artistPick ?? null;
  if (pick !== null) return <ArtistPick {...props} pick={pick} />;
  return (
    <>
      <DrawingCard {...props} />
      <ArtistSpectator t={props.t} />
    </>
  );
}

function NonArtist({ view, clock, send, t }: VoterProps) {
  if (view.myVote !== null) {
    return (
      <>
        <DrawingCard view={view} clock={clock} t={t} />
        <VoteLocked t={t} />
      </>
    );
  }
  return (
    <VoteForm
      view={view}
      clock={clock}
      heading={t.doodleBluff.whichIsReal}
      hint={t.doodleBluff.pickOneNotYourOwn}
      options={view.options ?? []}
      onLockIn={(optionId) => send({ type: "vote", optionId })}
      t={t}
    />
  );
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
      {view.isArtist ? <Artist view={view} clock={clock} send={send} t={t} /> : <NonArtist view={view} clock={clock} send={send} t={t} />}
    </div>
  );
}
