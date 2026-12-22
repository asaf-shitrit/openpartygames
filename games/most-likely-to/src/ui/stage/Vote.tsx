// No-TV stage for the vote phase: the prompt and who has voted, painted at phone scale.
// Layout only — the prompt is already on the player view; `stage` adds just `votedIds`.
import type { CSSProperties } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Avatar, Card, Icon, Tape } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { MltHostView } from "../../state";
import { avatarOf, isCompactRow, nameOf, PromptTitle } from "../common";

const CARD_STYLE: CSSProperties = {
  // Room above for the tape, which rides over the top edge towards the strip.
  marginTop: 6,
  padding: "18px 16px 10px",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

const VOTED_LABEL: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: "var(--opg-ink-secondary)",
};

const AVATAR_ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  flexWrap: "wrap",
};

const BADGE: CSSProperties = {
  position: "absolute",
  right: -4,
  bottom: -4,
  width: 18,
  height: 18,
  borderRadius: "50%",
  background: "var(--opg-highlight)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const PENDING_RING: CSSProperties = {
  borderRadius: "50%",
  border: "3px dashed var(--opg-muted)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  opacity: 0.6,
};

function VotedAvatar({
  players,
  id,
  size,
  t,
}: {
  players: PlayerSummary[];
  id: PlayerId;
  size: number;
  t: Dictionary;
}) {
  return (
    <div style={{ position: "relative" }}>
      <Avatar
        id={avatarOf(players, id)}
        size={size}
        alt={format(t.mostLikelyTo.avatarAlt, {
          name: nameOf(players, id, t.common.someone),
        })}
      />
      <div style={BADGE}>
        <Icon name="check" size={12} color="var(--opg-ink)" />
      </div>
    </div>
  );
}

/** A player the room is still waiting on: their own avatar, dimmed and ringed with a dash
 * instead of struck through, so a no-TV player can see who is holding things up — the data
 * was already on the stage, only the name was withheld. */
function PendingAvatar({
  players,
  id,
  size,
  t,
}: {
  players: PlayerSummary[];
  id: PlayerId;
  size: number;
  t: Dictionary;
}) {
  return (
    <div data-testid="stage-vote-pending" style={{ ...PENDING_RING, width: size, height: size }}>
      <Avatar
        id={avatarOf(players, id)}
        size={size - 8}
        alt={format(t.mostLikelyTo.stillVotingAlt, {
          name: nameOf(players, id, t.common.someone),
        })}
      />
    </div>
  );
}

/** Players who have not voted yet, in roster order. */
function pendingIds(view: MltHostView): PlayerId[] {
  return view.playerIds.filter((id) => !view.votedIds.includes(id));
}

export interface StageVoteProps {
  view: MltHostView;
  players: PlayerSummary[];
}

/** Avatar size in the row: eight still fit on one line at the smaller size. */
function rowAvatarSize(playerCount: number): number {
  return isCompactRow(playerCount) ? 32 : 40;
}

/** The stage region while the room votes: the prompt, and who has locked in. */
export function StageVote({ view, players }: StageVoteProps) {
  const { t } = useLocale();
  const size = rowAvatarSize(view.playerIds.length);
  return (
    <Card variant="L" tilt={-0.6} style={CARD_STYLE}>
      <Tape left={24} top={-20} width={140} height={34} />
      <PromptTitle prompt={view.prompt} size={26} level={1} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={VOTED_LABEL}>
          {format(t.mostLikelyTo.votedSoFar, {
            voted: view.votedIds.length,
            total: view.playerIds.length,
          })}
        </div>
        <div style={AVATAR_ROW}>
          {view.votedIds.map((id) => (
            <VotedAvatar key={id} players={players} id={id} size={size} t={t} />
          ))}
          {pendingIds(view).map((id) => (
            <PendingAvatar key={id} players={players} id={id} size={size} t={t} />
          ))}
        </div>
      </div>
    </Card>
  );
}
