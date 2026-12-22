// The TV's favourite: the winning link on a yellow card, who voted for it, the words it came
// from, and how everyone else did.
import type { PlayerSummary } from "@opg/protocol";
import { Card, Timer } from "@opg/ui";
import type { ServerClock } from "@opg/ui";
import { format, useLocale } from "@opg/i18n";
import { POINTS_PER_VOTE, type SketchLinkView } from "../state";
import { linkLabel, nameOf, sourceOf } from "./common";
import { runnersUp, votesLabel } from "./favourite";
import type { Tally } from "./favourite";
import { BODY, TV_RULE_GAP } from "./host-section";
import type { SectionProps } from "./host-section";
import { DrawingFrame, Faces, FavouriteStamp, LinkName, WordsSheet } from "./pieces";

/** The rows the panel has the height for, under the votes and the words it came from. */
const MOST_ROWS = 4;
const LINK_SIZE = 480;

/** Nobody voted: still a beat of its own, rather than a blank screen. */
function NoFavourite() {
  const { t } = useLocale();
  return (
    <div style={{ ...BODY, gap: 40 }}>
      <FavouriteStamp size={76} lift={0} />
      <div style={{ fontSize: 36, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>{t.sketchPhone.noFavourite}</div>
    </div>
  );
}

function WinningLink({ link, players, clock }: { link: SketchLinkView; players: PlayerSummary[]; clock: ServerClock }) {
  const { t } = useLocale();
  if (link.doodle === null) {
    return (
      <WordsSheet
        text={link.text}
        fontSize={56}
        ruleGap={TV_RULE_GAP}
        tilt={0.8}
        style={{ width: LINK_SIZE + 60, minHeight: 300, justifyContent: "center", paddingBlock: 36, paddingInlineEnd: 32 }}
      />
    );
  }
  const label = linkLabel(t, link.kind, nameOf(players, link.authorId, t.common.someone));
  return <DrawingFrame doodle={link.doodle} label={label} clock={clock} size={LINK_SIZE} tilt={0.8} border={5} />;
}

function WinnerCard({ link, votes, players, clock }: {
  link: SketchLinkView;
  votes: number;
  players: PlayerSummary[];
  clock: ServerClock;
}) {
  const { t } = useLocale();
  return (
    <Card
      tilt={-1}
      background="var(--opg-highlight-soft)"
      style={{
        maxWidth: 720,
        flexShrink: 0,
        border: "6px solid var(--opg-ink)",
        padding: "0 44px 30px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 20,
      }}
    >
      <FavouriteStamp size={76} lift={50} />
      <WinningLink link={link} players={players} clock={clock} />
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <LinkName link={link} players={players} avatar={64} fontSize={42} />
        <div style={{ fontSize: 42, fontWeight: 700, color: "var(--opg-marker-text)" }}>
          {format(t.sketchPhone.pointsAwarded, { points: votes * POINTS_PER_VOTE })}
        </div>
      </div>
    </Card>
  );
}

/** The words the favourite came from; nothing when it was the chain's first line. */
function CameFrom({ source, players }: { source: SketchLinkView | null; players: PlayerSummary[] }) {
  const { t } = useLocale();
  if (source === null) return null;
  const label = linkLabel(t, source.kind, nameOf(players, source.authorId, t.common.someone));
  return (
    <Card variant="M" tilt={0.6} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "18px 26px" }}>
      <div style={{ fontSize: 28, fontWeight: 700, color: "var(--opg-ink-secondary)" }}>
        {format(t.sketchPhone.itCameFrom, { label })}
      </div>
      <div style={{ fontSize: 40, fontWeight: 700, lineHeight: 1.2, overflowWrap: "anywhere" }}>{source.text}</div>
    </Card>
  );
}

function EveryoneElse({ tallies, players }: { tallies: readonly Tally[]; players: PlayerSummary[] }) {
  const { t } = useLocale();
  if (tallies.length === 0) return null;
  return (
    <>
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--opg-ink-secondary)" }}>
        {t.sketchPhone.everyoneElse}
      </div>
      <Card variant="Malt" style={{ padding: "0 26px" }}>
        {tallies.map(({ link, votes }, index) => (
          <div
            key={link.id}
            style={{
              minHeight: 76,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 18,
              borderTop: index === 0 ? undefined : "3px dashed var(--opg-muted)",
              fontSize: 32,
              fontWeight: 700,
            }}
          >
            <LinkName link={link} players={players} avatar={52} fontSize={32} />
            <div style={{ whiteSpace: "nowrap" }}>{votesLabel(t, votes)}</div>
          </div>
        ))}
      </Card>
    </>
  );
}

export function FavouriteStage({ view, players, deadline, timerStartedAt, clock }: SectionProps) {
  const { t } = useLocale();
  const links = view.links ?? [];
  const counts = view.voteCounts ?? {};
  const favourite = links.find((link) => link.id === view.favouriteId);
  if (favourite === undefined) return <NoFavourite />;
  const votes = counts[favourite.id] ?? 0;
  return (
    <div style={BODY}>
      <Timer
        deadline={deadline}
        clock={clock}
        size={130}
        startedAt={timerStartedAt}
        ticks
        style={{ position: "absolute", top: 0, insetInlineEnd: 0 }}
      />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 80, paddingTop: 30 }}>
        <WinnerCard link={favourite} votes={votes} players={players} clock={clock} />
        <div style={{ width: 680, display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 40, fontWeight: 700 }}>{votesLabel(t, votes)}</div>
          <Faces ids={view.favouriteVoterIds} players={players} size={58} />
          <CameFrom source={sourceOf(links, favourite.id)} players={players} />
          <EveryoneElse tallies={runnersUp(links, counts, favourite.id).slice(0, MOST_ROWS)} players={players} />
        </div>
      </div>
    </div>
  );
}
