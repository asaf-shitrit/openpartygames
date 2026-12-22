// No-TV stage once the verdict is in: a big yellow card for the pick (or everyone in the tie),
// stamped across its top edge, with the tally and who voted. Everyone else is a list below it.
import type { CSSProperties, ReactNode } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import { Avatar, Card, FxIn, TallyScratch } from "@opg/ui";
import { format, pickPluralByCount, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { MltReveal } from "../../state";
import { avatarOf, nameOf } from "../common";

/** How far the stamp rides up over the card's top edge. */
const STAMP_RISE = 24;

const CARD_STYLE: CSSProperties = {
  marginTop: STAMP_RISE,
  padding: "0 14px 12px",
  border: "5px solid var(--opg-ink)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 6,
  textAlign: "center",
};

/**
 * In the flow with a negative margin, not absolutely placed: at 200% text the stamp wraps, and
 * the card has to push its contents down for it.
 */
const STAMP_SLOT: CSSProperties = {
  position: "relative",
  zIndex: 1,
  width: "100%",
  marginTop: -(STAMP_RISE + 5),
  display: "flex",
  justifyContent: "center",
};

const CONTENT: CSSProperties = {
  position: "relative",
  width: "100%",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 6,
};

const WINNER_ROW: CSSProperties = {
  width: "100%",
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "center",
  gap: "8px 10px",
};

const LINE: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "center",
  gap: "2px 8px",
};

const VOTERS_LABEL: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: "var(--opg-ink-secondary)",
};

interface WinnerLook {
  avatar: number;
  name: number;
  votes: number;
  marks: number;
  voter: number;
  /** Vertical rhythm inside one winner. */
  gap: number;
}

const SOLO: WinnerLook = { avatar: 92, name: 28, votes: 24, marks: 36, voter: 32, gap: 4 };
const TIED: WinnerLook = { avatar: 84, name: 22, votes: 19, marks: 28, voter: 28, gap: 4 };
const CROWDED: WinnerLook = { avatar: 52, name: 17, votes: 16, marks: 22, voter: 22, gap: 2 };

function voteLabel(t: Dictionary, count: number): string {
  return format(pickPluralByCount(count, t.mostLikelyTo.votes), { count });
}

/** A lone pick has the card to itself; tied players share it, three to a line or two by two. */
function winnerBasis(count: number): string {
  if (count === 1) return "1 1 100%";
  return count === 4 ? "1 1 130px" : "1 1 88px";
}

function lookFor(count: number): WinnerLook {
  if (count === 1) return SOLO;
  return count === 2 ? TIED : CROWDED;
}

function winnerStyle(count: number, gap: number): CSSProperties {
  return {
    flex: winnerBasis(count),
    minWidth: 0,
    maxWidth: count === 1 ? undefined : 160,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap,
  };
}

function Voters({
  voters,
  size,
  labelled,
  players,
  t,
}: {
  voters: readonly PlayerId[];
  size: number;
  labelled: boolean;
  players: PlayerSummary[];
  t: Dictionary;
}) {
  return (
    <div data-testid="stage-voters" style={LINE}>
      {labelled ? <div style={VOTERS_LABEL}>{t.mostLikelyTo.votesFrom}</div> : null}
      <div style={{ ...LINE, gap: 4 }}>
        {voters.map((id) => (
          <Avatar
            key={id}
            id={avatarOf(players, id)}
            size={size}
            alt={format(t.mostLikelyTo.avatarAlt, { name: nameOf(players, id, t.common.someone) })}
          />
        ))}
      </div>
    </div>
  );
}

function Winner({
  id,
  label,
  winnerCount,
  voters,
  players,
  caption,
  t,
}: {
  id: PlayerId;
  label: string;
  winnerCount: number;
  voters: readonly PlayerId[];
  players: PlayerSummary[];
  caption: ReactNode;
  t: Dictionary;
}) {
  const look = lookFor(winnerCount);
  const votes = voteLabel(t, voters.length);
  return (
    <div style={winnerStyle(winnerCount, look.gap)}>
      <Avatar
        id={avatarOf(players, id)}
        size={look.avatar}
        alt={format(t.mostLikelyTo.avatarAlt, { name: nameOf(players, id, t.common.someone) })}
      />
      <div style={{ maxWidth: "100%", fontSize: look.name, fontWeight: 700, lineHeight: 1.1 }}>
        {label}
      </div>
      <div style={LINE}>
        <TallyScratch count={voters.length} drawn={voters.length} size={look.marks} label={votes} />
        <div style={{ fontSize: look.votes, fontWeight: 700, lineHeight: 1.2 }}>{votes}</div>
      </div>
      {caption}
      <Voters voters={voters} size={look.voter} labelled={winnerCount === 1} players={players} t={t} />
    </div>
  );
}

export interface WinnerCardProps {
  /** The pick, or everyone in the tie. */
  winnerIds: readonly PlayerId[];
  reveal: MltReveal;
  /** "Explain yourself, Dov!" */
  caption: string;
  stamp: ReactNode;
  /** Celebration drawn behind the card's contents, if this phone's vote landed. */
  burst: ReactNode;
  live: boolean;
  me: PlayerId | null;
  players: PlayerSummary[];
}

export function WinnerCard(props: WinnerCardProps) {
  const { winnerIds, reveal, me, players } = props;
  const { t } = useLocale();
  const tied = winnerIds.length > 1;
  const caption = (
    <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.25 }}>{props.caption}</div>
  );
  return (
    <FxIn live={props.live} preset="pop">
      <Card variant="L" tilt={-0.8} background="var(--opg-highlight-soft)" style={CARD_STYLE}>
        {props.burst}
        <div data-testid="stage-verdict-stamp" style={STAMP_SLOT}>
          {props.stamp}
        </div>
        <div style={CONTENT}>
          <div style={WINNER_ROW}>
            {winnerIds.map((id) => {
              const name = nameOf(players, id, t.common.someone);
              return (
                <Winner
                  key={id}
                  id={id}
                  label={id === me ? `${name}${t.mostLikelyTo.youSuffixLower}` : name}
                  winnerCount={winnerIds.length}
                  voters={reveal.tally[id] ?? []}
                  players={players}
                  caption={tied ? null : caption}
                  t={t}
                />
              );
            })}
          </div>
          {tied ? caption : null}
        </div>
      </Card>
    </FxIn>
  );
}

/** Everyone the room did not pick, most votes first; seats keep their order inside a count. */
export function othersByVotes(reveal: MltReveal, winnerIds: readonly PlayerId[]): PlayerId[] {
  const votes = (id: PlayerId) => reveal.tally[id]?.length ?? 0;
  const others = reveal.playerIds.filter((id) => !winnerIds.includes(id));
  const most = Math.max(0, ...others.map(votes));
  const counts = Array.from({ length: most + 1 }, (_, index) => most - index);
  return counts.flatMap((count) => others.filter((id) => votes(id) === count));
}
