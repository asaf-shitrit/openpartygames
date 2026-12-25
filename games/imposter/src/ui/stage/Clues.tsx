// No-TV stage for the clues phase: a single small, permanent row of avatars -- speaking
// order, the current speaker ringed, spoken ones struck through, skipped ones marked with a
// neutral skip badge. Everyone is talking out loud during this phase and only glancing down,
// so this is a glance, not a focus. Names are dropped: six names don't fit at 16px across
// 390px in one row, and the speaker's name is already said aloud and carried in words by the
// banner rendered beneath this in Phone.tsx.
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Avatar, Icon } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { ImposterHostView } from "../../state";
import { avatarOf, nameOf } from "./common";

const WRAP: CSSProperties = {
  boxSizing: "border-box",
  padding: "10px 12px",
  display: "flex",
  flexDirection: "column",
  gap: 8,
  background: "var(--opg-card)",
  border: "3px solid var(--opg-ink)",
  borderRadius: "22px 8px 20px 10px / 10px 20px 8px 22px",
};

const LABEL: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: "var(--opg-ink-secondary)",
  letterSpacing: "0.02em",
};

const HEADER: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  columnGap: 12,
};

const ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const SPOKEN_WRAP: CSSProperties = {
  position: "relative",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  opacity: 0.5,
};

const SKIPPED_WRAP: CSSProperties = {
  position: "relative",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const SKIPPED_BADGE: CSSProperties = {
  position: "absolute",
  insetInlineEnd: -5,
  top: -5,
  width: 19,
  height: 19,
  borderRadius: "50%",
  background: "var(--opg-paper)",
  border: "2px solid var(--opg-ink-secondary)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const STRIKE: CSSProperties = {
  position: "absolute",
  left: -3,
  right: -3,
  top: 18,
  height: 3,
  background: "var(--opg-ink)",
  transform: "rotate(-8deg)",
};

const SPEAKING_RING: CSSProperties = {
  width: 46,
  height: 46,
  boxSizing: "border-box",
  borderRadius: "50%",
  border: "3px solid var(--opg-marker)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "var(--opg-highlight-soft)",
};

function ClueAvatar({
  id,
  spoken,
  skipped,
  speaking,
  players,
}: {
  id: PlayerId;
  spoken: boolean;
  skipped: boolean;
  speaking: boolean;
  players: PlayerSummary[];
}) {
  const { t } = useLocale();
  const alt = format(t.imposter.avatarAlt, {
    name: nameOf(players, id, t.common.someone),
  });
  if (speaking) {
    return (
      <div style={SPEAKING_RING} data-testid="stage-clues-speaking">
        <Avatar id={avatarOf(players, id)} size={38} alt={alt} />
      </div>
    );
  }
  if (spoken) {
    return (
      <div style={SPOKEN_WRAP} data-testid="stage-clues-spoken">
        <Avatar id={avatarOf(players, id)} size={40} alt={alt} />
        <div style={STRIKE} aria-hidden="true" />
      </div>
    );
  }
  if (skipped) {
    return (
      <div style={SKIPPED_WRAP} data-testid="stage-clues-skipped">
        <Avatar id={avatarOf(players, id)} size={40} alt={alt} style={{ opacity: 0.5 }} />
        <div style={SKIPPED_BADGE}>
          <Icon
            name="skip"
            size={11}
            color="var(--opg-ink-secondary)"
            title={t.imposter.clues.skipped}
          />
        </div>
      </div>
    );
  }
  return <Avatar id={avatarOf(players, id)} size={40} alt={alt} />;
}

export interface StageCluesProps {
  view: ImposterHostView;
  players: PlayerSummary[];
}

/** The stage region during clues: small and permanent, a glance rather than a focus. */
export function StageClues({ view, players }: StageCluesProps) {
  const { t } = useLocale();
  const skippedIds = view.skippedSpeakerIds ?? [];
  return (
    <div style={WRAP}>
      <div style={HEADER}>
        <div style={LABEL}>{t.imposter.clues.orderLabelStage}</div>
        {view.clueLap === null ? null : (
          <div style={LABEL}>{format(t.imposter.clues.lapOf, view.clueLap)}</div>
        )}
      </div>
      <div style={ROW}>
        {view.clueOrder.map((id) => (
          <ClueAvatar
            key={id}
            id={id}
            spoken={view.doneSpeakerIds.includes(id)}
            skipped={skippedIds.includes(id)}
            speaking={id === view.currentSpeakerId}
            players={players}
          />
        ))}
      </div>
    </div>
  );
}
