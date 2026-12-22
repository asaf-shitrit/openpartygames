// The TV while the room votes: every link of the chain on a card of its own, and who has voted.
import type { PlayerSummary } from "@opg/protocol";
import { Card, Timer } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import type { SketchLinkView } from "../state";
import { linkLabel, nameOf } from "./common";
import { BODY } from "./host-section";
import type { SectionProps } from "./host-section";
import { DrawingFrame, PlayerAvatar, TaskHeading, TickedFaces } from "./pieces";

const TILTS = [-1, 0.8, -0.6, 1, -1, 0.6, -0.8] as const;

function LinkCard({ link, seat, players, clock }: {
  link: SketchLinkView;
  seat: number;
  players: PlayerSummary[];
  clock: ServerClock;
}) {
  const { t } = useLocale();
  const name = nameOf(players, link.authorId, t.common.someone);
  return (
    <Card
      variant={seat % 2 === 0 ? "M" : "Malt"}
      tilt={TILTS[seat % TILTS.length]}
      style={{
        flex: "1 1 0",
        minWidth: 0,
        maxWidth: 260,
        height: 480,
        padding: "16px 12px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <PlayerAvatar id={link.authorId} players={players} size={64} />
      <div style={{ maxWidth: "100%", fontSize: 28, fontWeight: 700, lineHeight: 1.15, textAlign: "center", overflowWrap: "anywhere" }}>
        {name}
      </div>
      <div style={{ flex: "1 1 auto", width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {link.doodle === null ? (
          <div style={{ minWidth: 0, fontSize: 32, fontWeight: 700, lineHeight: 1.25, textAlign: "center", overflowWrap: "anywhere" }}>
            {link.text}
          </div>
        ) : (
          <DrawingFrame doodle={link.doodle} label={linkLabel(t, link.kind, name)} clock={clock} size={200} border={3} />
        )}
      </div>
    </Card>
  );
}

export function VoteStage({ view, players, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  return (
    <div style={{ ...BODY, alignItems: "stretch" }}>
      <div style={{ minHeight: 130, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <TaskHeading size={76}>{t.sketchPhone.pickFavouriteHost}</TaskHeading>
        <Timer
          deadline={deadline}
          clock={clock}
          size={130}
          startedAt={timerStartedAt}
          ticks
          style={{ position: "absolute", top: 0, insetInlineEnd: 0 }}
        />
      </div>
      {/* No live tally while the vote is open: a count can steer the votes that follow it. */}
      <div style={{ flex: "1 1 auto", minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 20 }}>
        {(view.links ?? []).map((link, seat) => (
          <LinkCard key={link.id} link={link} seat={seat} players={players} clock={clock} />
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, fontSize: 32, fontWeight: 700 }}>
        <div style={{ marginInlineEnd: 12 }}>{t.sketchPhone.voteOnPhone}</div>
        <TickedFaces ids={view.playerIds} doneIds={view.votedIds} players={players} size={46} tick={26} />
        <div style={{ marginInlineStart: 12, color: "var(--opg-ink-secondary)" }}>
          {format(t.sketchPhone.votedOfTotal, { voted: view.votedIds.length, total: view.playerIds.length })}
        </div>
      </div>
    </div>
  );
}
