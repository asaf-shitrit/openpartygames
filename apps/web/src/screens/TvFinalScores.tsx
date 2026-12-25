// design/TVFinalScores.dc.html — lobby results screen after a game, ending in the crown ceremony.
import type {
  Award,
  GameResultSummary,
  HostRoomView,
  PlayerId,
  PlayerSummary,
} from "@opg/protocol";
import {
  Avatar,
  Card,
  Confetti,
  CountUp,
  Crown,
  FxIn,
  fitTextSize,
  Highlight,
  Marker,
  reached,
  Tape,
  Tally,
  TvHeader,
  useBeatEntries,
  useCue,
  useMoment,
  useMusic,
} from "@opg/ui";
import type {
  Beat,
  CueHandle,
  CueId,
  CueOptions,
  Moment,
  MusicId,
  ServerClock,
} from "@opg/ui";
import { format, joinNamesAnd, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { awardCopyFor, describableAwards } from "../games";
import { countAwardsShown, FinaleAnnouncer } from "./FinaleAnnouncer";
import { PointArrow, TvPage } from "./shared";
import {
  FINALE_TIMING,
  crownBanner,
  crownCopy,
  finaleBeats,
  participantIds,
  rankPlayers,
  topRank,
} from "./finale-timeline";
import type { RankedPlayer } from "./finale-timeline";

const FALLBACK_CLOCK: ServerClock = { now: () => Date.now() };

/** Names are single words up to 12 letters: they break inside a word before leaving their box. */
const WRAPPING_TEXT = { maxWidth: "100%", overflowWrap: "anywhere" } as const;

function formatScore(score: number): string {
  return score.toLocaleString("en-US");
}

function findPlayer(
  players: readonly PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (!id) return null;
  return players.find((player) => player.id === id) ?? null;
}

function nameOf(
  players: readonly PlayerSummary[],
  id: PlayerId | null,
  someone: string,
): string {
  return findPlayer(players, id)?.name ?? someone;
}

function avatarOf(players: readonly PlayerSummary[], id: PlayerId | null) {
  return findPlayer(players, id)?.avatar ?? null;
}

function cueOptions(cue: CueId): CueOptions | undefined {
  if (cue === "drumroll") return { durationMs: FINALE_TIMING.drumrollMs };
  return undefined;
}

function EmptyFinalScores({ t, code }: { t: Dictionary; code: string }) {
  return (
    <TvPage>
      <TvHeader variant="brand" roomCode={code} />
      <div
        style={{
          flexGrow: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Marker level={1} size={64}>{t.results.waitingForFinalScores}</Marker>
      </div>
    </TvPage>
  );
}

interface Stage {
  wrapLive: boolean;
  awardsShown: number;
  awardLiveIndex: number | null;
  crownIntroReached: boolean;
  crownIntroLive: boolean;
  thirdReached: boolean;
  thirdLive: boolean;
  secondReached: boolean;
  secondLive: boolean;
  crownReached: boolean;
  crownLive: boolean;
  settleReached: boolean;
  settleLive: boolean;
}

function isLive(moment: Moment, id: string): boolean {
  return moment.live && moment.beatId === id;
}

function liveAwardIndex(moment: Moment): number | null {
  if (!moment.live || moment.beatId === null) return null;
  if (!moment.beatId.startsWith("award-")) return null;
  const index = Number(moment.beatId.slice("award-".length));
  return Number.isNaN(index) ? null : index;
}

function stageFromMoment(moment: Moment, beats: readonly Beat[]): Stage {
  return {
    wrapLive: isLive(moment, "wrap"),
    awardsShown: countAwardsShown(beats, moment),
    awardLiveIndex: liveAwardIndex(moment),
    crownIntroReached: reached(moment, beats, "crown-intro"),
    crownIntroLive: isLive(moment, "crown-intro"),
    thirdReached: reached(moment, beats, "third"),
    thirdLive: isLive(moment, "third"),
    secondReached: reached(moment, beats, "second"),
    secondLive: isLive(moment, "second"),
    crownReached: reached(moment, beats, "crown"),
    crownLive: isLive(moment, "crown"),
    settleReached: reached(moment, beats, "settle"),
    settleLive: isLive(moment, "settle"),
  };
}

interface RowSize {
  minHeight: number;
  rowGap: number;
  avatar: number;
  rank: number;
  text: number;
  crown: number;
  title: number;
}

/**
 * The scoreboard is drawn as big as its player count lets it be. Three award chips with long
 * names stand three rows deep under it, on a stage that cannot scroll, so eight rows have to
 * give up what five do not.
 */
function rowSize(playerCount: number): RowSize {
  if (playerCount <= 5) {
    return { minHeight: 96, rowGap: 14, avatar: 72, rank: 48, text: 40, crown: 40, title: 64 };
  }
  if (playerCount === 6) {
    return { minHeight: 80, rowGap: 10, avatar: 58, rank: 42, text: 36, crown: 38, title: 56 };
  }
  // Tally's "×N" text is 0.75 * its crown, so 38 is what keeps it over the TV's 28px floor.
  return { minHeight: 58, rowGap: 6, avatar: 44, rank: 36, text: 32, crown: 38, title: 44 };
}

function ScoreRow({
  t,
  row,
  players,
  winner,
  size,
}: {
  t: Dictionary;
  row: RankedPlayer;
  players: PlayerSummary[];
  winner: boolean;
  size: RowSize;
}) {
  const player = findPlayer(players, row.id);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "2px 24px",
        minHeight: size.minHeight,
        boxSizing: "border-box",
        background:
          row.rank === 1 ? "var(--opg-highlight-soft)" : "var(--opg-card)",
        border: "4px solid var(--opg-ink)",
        borderRadius:
          row.rank % 2 === 1
            ? "var(--opg-radius-m)"
            : "var(--opg-radius-m-alt)",
      }}
    >
      <div
        className="opg-marker"
        style={{
          width: size.rank,
          fontSize: size.rank,
          lineHeight: 1,
          color: row.rank === 1 ? "var(--opg-marker)" : "var(--opg-ink)",
        }}
      >
        {row.rank}
      </div>
      <Avatar id={avatarOf(players, row.id)} size={size.avatar} />
      <div style={{ flexGrow: 1, fontSize: size.text, fontWeight: 700 }}>
        {nameOf(players, row.id, t.common.someone)}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {player && player.crowns > 0 ? (
          <Tally count={player.crowns} size={size.crown} />
        ) : null}
        {winner ? (
          <div
            className="opg-marker"
            style={{
              fontSize: 28,
              lineHeight: 1,
              color: "var(--opg-marker)",
              transform: "rotate(-6deg)",
            }}
          >
            {t.results.newBadge}
          </div>
        ) : null}
      </div>
      <div
        style={{
          width: 140,
          textAlign: "end",
          fontSize: size.text,
          fontWeight: 700,
        }}
      >
        {formatScore(row.score)}
      </div>
    </div>
  );
}

function ScoresList({
  t,
  ranked,
  players,
  winners,
}: {
  t: Dictionary;
  ranked: RankedPlayer[];
  players: PlayerSummary[];
  winners: readonly PlayerId[];
}) {
  const winnerSet = new Set(winners);
  const size = rowSize(ranked.length);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Always paired with a level-1 title above it (Game over, or the crown banner). */}
      <Marker level={2} size={size.title}>{t.results.finalScores}</Marker>
      <div style={{ display: "flex", flexDirection: "column", gap: size.rowGap }}>
        {ranked.map((row) => (
          <ScoreRow
            key={row.id}
            t={t}
            row={row}
            players={players}
            winner={winnerSet.has(row.id)}
            size={size}
          />
        ))}
      </div>
    </div>
  );
}

function vipName(
  t: Dictionary,
  players: readonly PlayerSummary[],
  vipId: PlayerId | null,
) {
  return vipId ? nameOf(players, vipId, t.common.someone) : null;
}

function FinalScoresFooter({ t, vip }: { t: Dictionary; vip: string | null }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        fontSize: 38,
        fontWeight: 700,
      }}
    >
      <PointArrow />
      {vip ? (
        <Highlight style={{ padding: "0 6px" }}>
          <span>{vip}</span>
        </Highlight>
      ) : null}
      <div>{t.results.picksNextGame}</div>
    </div>
  );
}

function WrapBanner({
  t,
  show,
  live,
}: {
  t: Dictionary;
  show: boolean;
  live: boolean;
}) {
  if (!show) return null;
  return (
    <FxIn live={live} preset="slideIn">
      <Marker level={1} size={72}>{t.results.wrapBanner}</Marker>
    </FxIn>
  );
}

function AwardCard({
  t,
  award,
  copy,
  players,
  live,
}: {
  t: Dictionary;
  award: Award;
  copy: { title: string; detail: string };
  players: PlayerSummary[];
  live: boolean;
}) {
  const names = joinNamesAnd(
    t.common,
    award.playerIds.map((id) => nameOf(players, id, t.common.someone)),
  );
  return (
    // Shrinks rather than wraps onto a row of its own: an award eight players tie for would
    // otherwise take the full width, and three of them the whole stage (issue #197).
    <FxIn live={live} preset="tapeOn" style={{ flex: "0 1 auto", minWidth: 0 }}>
      <Card
        variant="M"
        tilt={-1}
        style={{
          height: "100%",
          padding: "18px 22px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          minWidth: 220,
        }}
      >
        <Tape left={70} top={-20} width={100} height={32} rotate={-4} />
        <div style={{ display: "flex", gap: 6 }}>
          {award.playerIds.map((id) => (
            <Avatar
              key={id}
              id={avatarOf(players, id)}
              size={48}
              alt={nameOf(players, id, t.common.someone)}
            />
          ))}
        </div>
        <Marker size={30}>{copy.title}</Marker>
        <div style={{ ...WRAPPING_TEXT, fontSize: 28, fontWeight: 700 }}>{names}</div>
        <div style={{ ...WRAPPING_TEXT, fontSize: 28, color: "var(--opg-ink-secondary)" }}>
          {copy.detail}
        </div>
      </Card>
    </FxIn>
  );
}

function AwardStrip({
  awards,
  awardsShown,
  liveIndex,
  gameId,
  players,
}: {
  awards: readonly Award[];
  awardsShown: number;
  liveIndex: number | null;
  gameId: string;
  players: PlayerSummary[];
}) {
  const { t } = useLocale();
  const cards = awards
    .slice(0, awardsShown)
    .map((award, index) => {
      const copy = awardCopyFor(gameId, award, t);
      if (copy === null) return null;
      return (
        <AwardCard
          key={award.id}
          t={t}
          award={award}
          copy={copy}
          players={players}
          live={index === liveIndex}
        />
      );
    })
    .filter((card) => card !== null);
  if (cards.length === 0) return null;
  return <div style={{ display: "flex", gap: 20 }}>{cards}</div>;
}

/**
 * The most winners an award chip names. A longer list wraps the slim strip onto rows the settled
 * layout has no room for (issue #197), so past it the chip shows their faces instead: the
 * scoreboard right below pairs every face with its name.
 */
const MOST_NAMED_IN_CHIP = 2;

function ChipWinners({
  t,
  award,
  players,
}: {
  t: Dictionary;
  award: Award;
  players: PlayerSummary[];
}) {
  if (award.playerIds.length > MOST_NAMED_IN_CHIP) {
    return (
      <div style={{ display: "flex", gap: 4 }}>
        {award.playerIds.map((id) => (
          <Avatar
            key={id}
            id={avatarOf(players, id)}
            size={36}
            alt={nameOf(players, id, t.common.someone)}
          />
        ))}
      </div>
    );
  }
  const names = joinNamesAnd(
    t.common,
    award.playerIds.map((id) => nameOf(players, id, t.common.someone)),
  );
  return <span style={{ fontSize: 28, fontWeight: 700 }}>{names}</span>;
}

/** Small chip per award, title plus winners, used in the settled layout's slim strip. */
function AwardChip({
  t,
  award,
  copy,
  players,
}: {
  t: Dictionary;
  award: Award;
  copy: { title: string; detail: string };
  players: PlayerSummary[];
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 16px",
        background: "var(--opg-card)",
        border: "3px solid var(--opg-ink)",
        borderRadius: "var(--opg-radius-button)",
      }}
    >
      <Marker size={28}>{copy.title}</Marker>
      <ChipWinners t={t} award={award} players={players} />
    </div>
  );
}

/** Settled layout's slim strip: small chips instead of the ceremony's full cards. */
function SlimAwardStrip({
  awards,
  gameId,
  players,
}: {
  awards: readonly Award[];
  gameId: string;
  players: PlayerSummary[];
}) {
  const { t } = useLocale();
  const chips = awards
    .map((award) => {
      const copy = awardCopyFor(gameId, award, t);
      if (copy === null) return null;
      return (
        <AwardChip
          key={award.id}
          t={t}
          award={award}
          copy={copy}
          players={players}
        />
      );
    })
    .filter((chip) => chip !== null);
  if (chips.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{chips}</div>
  );
}

/** How big each winner's face is drawn, so any tie's faces stand in the card: two rows of four at most. */
function winnerFaceSize(count: number): number {
  if (count === 1) return 260;
  if (count === 2) return 200;
  if (count === 3) return 160;
  return 118;
}

/** The crown sits down onto the head it belongs to, tilted. */
function CrownedFace({
  row,
  players,
  size,
  someone,
}: {
  row: RankedPlayer;
  players: PlayerSummary[];
  size: number;
  someone: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <Crown
        size={size * 0.65}
        strokeWidth={1.1 * (260 / size) ** 0.5}
        tips
        style={{ position: "relative", marginBottom: size * -0.13, transform: "rotate(-8deg)" }}
      />
      <Avatar
        id={avatarOf(players, row.id)}
        size={size}
        alt={nameOf(players, row.id, someone)}
      />
    </div>
  );
}

/** The headline as big as its winners' names allow: 604px is the width inside the card. */
function crownLineSize(line: string, winnerCount: number): number {
  const max = winnerCount === 1 ? 76 : 56;
  return fitTextSize(line, { max, min: 48, widthPx: 604 });
}

/** The winner, big: who took the crown and with how many points. A tie stands together. */
function WinnerCard({
  t,
  ranked,
  players,
  crownLine,
}: {
  t: Dictionary;
  ranked: RankedPlayer[];
  players: PlayerSummary[];
  crownLine: string | null;
}) {
  const winners = ranked.filter((row) => row.rank === 1);
  const score = winners[0]?.score;
  return (
    <Card
      variant="L"
      tilt={-1}
      style={{
        marginTop: 22,
        padding: "44px 44px 40px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
      }}
    >
      <Tape left={250} top={-24} width={200} height={48} rotate={-3} />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 20 }}>
        {winners.map((row) => (
          <CrownedFace
            key={row.id}
            row={row}
            players={players}
            size={winnerFaceSize(winners.length)}
            someone={t.common.someone}
          />
        ))}
      </div>
      {crownLine ? (
        <Highlight>
          <Marker
            level={1}
            size={crownLineSize(crownLine, winners.length)}
            style={{ ...WRAPPING_TEXT, lineHeight: 1.15, textAlign: "center" }}
          >
            {crownLine}
          </Marker>
        </Highlight>
      ) : null}
      {score === undefined ? null : (
        <div style={{ fontSize: 40, fontWeight: 700 }}>
          {format(t.results.points, { score: formatScore(score) })}
        </div>
      )}
    </Card>
  );
}

function CrownIntro({ t, stage }: { t: Dictionary; stage: Stage }) {
  if (!stage.crownIntroReached || stage.crownReached) return null;
  return (
    <div style={{ position: "relative" }}>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: -20,
          background: "rgba(43,43,43,0.55)",
          borderRadius: 24,
        }}
      />
      <FxIn
        live={stage.crownIntroLive}
        preset="fadeIn"
        style={{ position: "relative" }}
      >
        <Marker level={1} size={64}>{t.results.crownGoesTo}</Marker>
      </FxIn>
    </div>
  );
}

function RankReveal({
  t,
  ranked,
  players,
  rank,
  visible,
  live,
  label,
}: {
  t: Dictionary;
  ranked: RankedPlayer[];
  players: PlayerSummary[];
  rank: number;
  visible: boolean;
  live: boolean;
  label: string;
}) {
  const rows = ranked.filter((row) => row.rank === rank);
  if (!visible || rows.length === 0) return null;
  return (
    <FxIn live={live} preset="pop">
      <div style={{ display: "flex", gap: 24 }}>
        {rows.map((row) => (
          <div
            key={row.id}
            style={{ display: "flex", alignItems: "center", gap: 14 }}
          >
            <Avatar id={avatarOf(players, row.id)} size={64} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                className="opg-marker"
                style={{ fontSize: 28, color: "var(--opg-ink-secondary)" }}
              >
                {label}
              </span>
              <div style={{ fontSize: 32, fontWeight: 700 }}>
                {nameOf(players, row.id, t.common.someone)}
              </div>
              <CountUp
                from={0}
                to={row.score}
                live={live}
                style={{ fontSize: 28, fontWeight: 700 }}
              />
            </div>
          </div>
        ))}
      </div>
    </FxIn>
  );
}

function CrownReveal({
  t,
  stage,
  ranked,
  players,
  crownLine,
}: {
  t: Dictionary;
  stage: Stage;
  ranked: RankedPlayer[];
  players: PlayerSummary[];
  crownLine: string | null;
}) {
  if (!stage.crownReached) return null;
  const winners = ranked.filter((row) => row.rank === 1);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12,
        position: "relative",
      }}
    >
      {/* The crowns hang 50px above the avatars; the margin keeps them off the award cards. */}
      <div style={{ display: "flex", gap: 24, marginTop: 50 }}>
        {winners.map((row) => (
          <div key={row.id} style={{ position: "relative" }}>
            <FxIn
              live={stage.crownLive}
              preset="slam"
              style={{
                position: "absolute",
                top: -50,
                left: "50%",
                transform: "translateX(-50%)",
              }}
            >
              <Crown size={90} style={{ transform: "rotate(-8deg)" }} />
            </FxIn>
            <Avatar
              id={avatarOf(players, row.id)}
              size={140}
              alt={nameOf(players, row.id, t.common.someone)}
            />
          </div>
        ))}
      </div>
      {crownLine ? (
        <Marker level={1} size={56} style={{ ...WRAPPING_TEXT, textAlign: "center" }}>
          {crownLine}
        </Marker>
      ) : null}
      <Confetti live={stage.crownLive} surface="tv" />
    </div>
  );
}

function NotCompletedView({
  t,
  view,
  ranked,
}: {
  t: Dictionary;
  view: HostRoomView;
  ranked: RankedPlayer[];
}) {
  const gameName =
    view.games.find((g) => g.id === view.lastResult?.gameId)?.name ??
    t.results.finalScores;
  return (
    <TvPage>
      <TvHeader variant="game" gameName={gameName} roomCode={view.code} />
      <div
        style={{
          flexGrow: 1,
          display: "flex",
          flexDirection: "column",
          gap: 24,
        }}
      >
        <Marker level={1} size={64}>{t.results.gameOver}</Marker>
        <ScoresList t={t} ranked={ranked} players={view.players} winners={[]} />
      </div>
      <FinalScoresFooter t={t} vip={vipName(t, view.players, view.vipId)} />
    </TvPage>
  );
}

/** For a game a deploy took away mid-play: what happened, and who picks the next one. */
function RemovedGameView({ t, view }: { t: Dictionary; view: HostRoomView }) {
  return (
    <TvPage>
      <TvHeader variant="brand" roomCode={view.code} />
      <div
        style={{
          flexGrow: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 24,
          textAlign: "center",
        }}
      >
        <Marker level={1} size={76}>{t.results.gameRemoved}</Marker>
        <div style={{ fontSize: 38, lineHeight: 1.35 }}>{t.results.gameRemovedDetail}</div>
      </div>
      <FinalScoresFooter t={t} vip={vipName(t, view.players, view.vipId)} />
    </TvPage>
  );
}

interface FinaleBodyProps {
  t: Dictionary;
  view: HostRoomView;
  ranked: RankedPlayer[];
  winners: readonly PlayerId[];
  /** Read aloud by the announcer: every winner by name. */
  crownLine: string | null;
  /** Drawn on the stage: `crownBanner`, which stops naming winners past a few. */
  crownHeadline: string | null;
  stage: Stage;
  awards: readonly Award[];
  gameId: string;
}

/** Ceremony layout: awards row, then the crown stage. Never shown once settled. */
function CeremonyLayout({
  t,
  view,
  ranked,
  crownHeadline,
  stage,
  awards,
  gameId,
}: Omit<FinaleBodyProps, "winners" | "crownLine">) {
  return (
    <div
      style={{
        flexGrow: 1,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 32,
      }}
    >
      <WrapBanner t={t} show={!stage.crownIntroReached} live={stage.wrapLive} />
      <AwardStrip
        awards={awards}
        awardsShown={stage.awardsShown}
        liveIndex={stage.awardLiveIndex}
        gameId={gameId}
        players={view.players}
      />
      <CrownIntro t={t} stage={stage} />
      <RankReveal
        t={t}
        ranked={ranked}
        players={view.players}
        rank={3}
        visible={stage.thirdReached}
        live={stage.thirdLive}
        label={t.results.thirdPlaceLabel}
      />
      <RankReveal
        t={t}
        ranked={ranked}
        players={view.players}
        rank={2}
        visible={stage.secondReached}
        live={stage.secondLive}
        label={t.results.secondPlaceLabel}
      />
      <CrownReveal
        t={t}
        stage={stage}
        ranked={ranked}
        players={view.players}
        crownLine={crownHeadline}
      />
    </div>
  );
}

/** Settled layout: the winner on a card of their own, beside the scoreboard and the awards. */
function SettledLayout({
  t,
  view,
  ranked,
  winners,
  crownHeadline,
  stage,
  awards,
  gameId,
}: Omit<FinaleBodyProps, "crownLine">) {
  return (
    <FxIn
      live={stage.settleLive}
      preset="fadeIn"
      style={{
        flexGrow: 1,
        display: "grid",
        gridTemplateColumns: "700px minmax(0, 1fr)",
        gap: 64,
        alignItems: "start",
      }}
    >
      <WinnerCard
        t={t}
        ranked={ranked}
        players={view.players}
        crownLine={crownHeadline}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <ScoresList t={t} ranked={ranked} players={view.players} winners={winners} />
        <SlimAwardStrip awards={awards} gameId={gameId} players={view.players} />
      </div>
    </FxIn>
  );
}

function FinaleBody(props: FinaleBodyProps) {
  const { t, stage, crownLine } = props;
  return (
    <>
      {stage.settleReached ? (
        <SettledLayout {...props} />
      ) : (
        <CeremonyLayout {...props} />
      )}
      <FinaleAnnouncer
        t={t}
        gameId={props.gameId}
        awards={props.awards}
        players={props.view.players}
        awardsShown={stage.awardsShown}
        crownReached={stage.crownReached}
        crownLine={crownLine}
      />
    </>
  );
}

export interface TvFinalScoresProps {
  view: HostRoomView;
  clock?: ServerClock;
}

function awardsOf(result: GameResultSummary | null): readonly Award[] {
  if (result === null) return [];
  return result.awards ?? [];
}

/** Old or skewed payloads can lack `completed`; the crown list is the signal they carried. */
function completedOf(result: GameResultSummary): boolean {
  return result.completed ?? result.winnerIds.length > 0;
}

function gameIdOf(result: GameResultSummary | null): string {
  return result?.gameId ?? "";
}

function winnerIdsOf(result: GameResultSummary): readonly PlayerId[] {
  return result.winnerIds ?? [];
}

function scoresOf(
  result: GameResultSummary | null,
): Readonly<Record<PlayerId, number>> {
  if (result === null) return {};
  return result.scores;
}

function finishedAtOf(result: GameResultSummary | null): number | null {
  // A game that ended early shows "Game over" only, so it has no ceremony to anchor.
  if (result === null || !completedOf(result)) return null;
  return result.finishedAt ?? 0;
}

function gameNameFor(t: Dictionary, view: HostRoomView, gameId: string): string {
  const found = view.games.find((g) => g.id === gameId);
  if (found === undefined) return t.results.finalScores;
  return found.name;
}

function playCueOnEnter(
  beat: Beat,
  play: (cue: CueId, options?: CueOptions) => CueHandle,
): void {
  if (beat.cue === undefined) return;
  play(beat.cue, cueOptions(beat.cue));
}

/** Lobby music once the ceremony is over (or never ran); silence while it plays. */
export function finaleMusic(
  result: GameResultSummary | null,
  settleReached: boolean,
): MusicId | null {
  if (result === null || !completedOf(result) || settleReached) return "lobby";
  return null;
}

export function TvFinalScores({
  view,
  clock = FALLBACK_CLOCK,
}: TvFinalScoresProps) {
  const { t } = useLocale();
  const result = view.lastResult;
  const scores = scoresOf(result);
  const ranked = rankPlayers(
    scores,
    participantIds(
      scores,
      view.players.map((player) => player.id),
    ),
  );
  const awards = awardsOf(result);
  const beats = finaleBeats({
    // Only awards the game can put into words get a beat, so no empty card is stamped.
    awardCount: describableAwards(gameIdOf(result), awards, t).length,
    // The highest rank on screen decides the third and second beats; a tie for first has neither.
    rankedCount: topRank(ranked),
  });
  const moment = useMoment(beats, finishedAtOf(result), clock);
  const play = useCue();
  const stage = stageFromMoment(moment, beats);
  // Quiet while the ceremony plays; the lobby loop comes back once it settles.
  useMusic(finaleMusic(result, stage.settleReached));

  useBeatEntries(beats, moment, (beat) => playCueOnEnter(beat, play));

  if (result === null) return <EmptyFinalScores t={t} code={view.code} />;
  if (result.gameRemoved) return <RemovedGameView t={t} view={view} />;
  if (!completedOf(result))
    return <NotCompletedView t={t} view={view} ranked={ranked} />;

  const gameName = gameNameFor(t, view, gameIdOf(result));
  const winnerNames = winnerIdsOf(result).map((id) =>
    nameOf(view.players, id, t.common.someone),
  );

  return (
    <TvPage>
      <TvHeader
        variant="game"
        gameName={gameName}
        progress={t.results.finalScores}
        roomCode={view.code}
      />
      <FinaleBody
        t={t}
        view={view}
        ranked={ranked}
        winners={winnerIdsOf(result)}
        crownLine={crownCopy(t, winnerNames)}
        crownHeadline={crownBanner(t, winnerNames)}
        stage={stage}
        awards={awards}
        gameId={result.gameId}
      />
      <FinalScoresFooter t={t} vip={vipName(t, view.players, view.vipId)} />
    </TvPage>
  );
}
