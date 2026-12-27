// design/TVLanding.dc.html — the host landing screen.
import { useState } from "react";
import { format, gameLandingBlurb, gameName, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { ApiError, createRoom } from "../api";
import { LANDING_GAMES, fewestPlayers, takesWholeRow } from "../games";
import type { LandingGame } from "../games";
import { GITHUB_URL } from "../links";
import { Link, navigate } from "../router";
import {
  Avatar,
  Button,
  Card,
  Highlight,
  Marker,
  StickyNote,
  Tape,
  TvHeader,
  useSound,
} from "@opg/ui";
import { cardDensity } from "./card-density";
import type { CardDensity } from "./card-density";
import { TvPage } from "./shared";
import { ShowOnTvChip } from "./ShowOnTv";
import { TvFullTonight } from "./TvFullTonight";

function steps(t: Dictionary["landing"], games: readonly LandingGame[]) {
  return [
    { n: "1", text: t.step1, tilt: -1.5 },
    { n: "2", text: format(t.step2, { min: fewestPlayers(games) }), tilt: 1 },
    { n: "3", text: t.step3, tilt: -0.5 },
  ];
}

/** The largest size that keeps "your TV and phones" on one line in the 760px hero column. */
const HERO_SIZE = 76;

function LandingHero({
  busy,
  error,
  onStart,
  t,
}: {
  busy: boolean;
  error: string | null;
  onStart: () => void;
  t: Dictionary["landing"];
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
      {/* Split across two Markers so the highlighted half can sit on its own line; the real
          heading tag wraps both, so a screen reader reads them as the one heading they form
          together rather than as two. */}
      <h1 style={{ margin: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <Marker size={HERO_SIZE} style={{ lineHeight: 1.12 }}>
          {t.heroLine1}
        </Marker>
        <Highlight style={{ alignSelf: "flex-start", padding: "0 14px" }}>
          <Marker size={HERO_SIZE} style={{ lineHeight: 1.12 }}>
            {t.heroTvAndPhones}
          </Marker>
        </Highlight>
      </h1>
      <div style={{ maxWidth: 900, fontSize: 38, lineHeight: 1.35 }}>
        {t.tvTagline}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
        <Button
          size="hero"
          onClick={busy ? undefined : onStart}
          disabled={busy}
        >
          <span>{busy ? t.starting : t.startRoom}</span>
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FBF8F1"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 12h15M13 6l6 6-6 6" />
          </svg>
        </Button>
        <Avatar id="star" size={110} style={{ transform: "rotate(8deg)" }} />
      </div>
      {error ? (
        <div
          role="alert"
          style={{
            fontSize: 28,
            fontWeight: 700,
            color: "var(--opg-marker)",
          }}
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}

/*
 * Two columns once there are three games: a single one pushed the how-to-play steps and the
 * footer past the stage's bottom edge, which does not scroll. An odd game out takes the whole
 * last row, so its blurb fits on one line and nothing sits beside an empty half. `wide` (one
 * or two games) keeps the original single-column story-card look.
 */
interface ShowcaseMetrics {
  columns: 1 | 2;
  gridGap: number;
  padding: string;
  gap: number;
  name: number;
  avatar: number;
  /** Null leaves the description off the card: past six games there is no room for it. */
  blurb: number | null;
  blurbLineHeight: number;
}

const SHOWCASE_METRICS = {
  wide: {
    columns: 1,
    gridGap: 28,
    padding: "24px 32px",
    gap: 10,
    name: 56,
    avatar: 76,
    blurb: 30,
    blurbLineHeight: 1.3,
  },
  dense: {
    columns: 2,
    gridGap: 12,
    padding: "18px 22px",
    gap: 6,
    name: 38,
    avatar: 48,
    blurb: 28,
    blurbLineHeight: 1.3,
  },
  snug: {
    columns: 2,
    gridGap: 10,
    padding: "10px 22px",
    gap: 2,
    name: 34,
    avatar: 44,
    blurb: 28,
    blurbLineHeight: 1.2,
  },
  compact: {
    columns: 2,
    gridGap: 12,
    padding: "12px 22px",
    gap: 4,
    name: 36,
    avatar: 44,
    blurb: null,
    blurbLineHeight: 1.3,
  },
} satisfies Record<CardDensity, ShowcaseMetrics>;

function GameShowcase({
  games,
  playersRangeTemplate,
}: {
  games: readonly LandingGame[];
  playersRangeTemplate: string;
}) {
  const { t } = useLocale();
  const metrics = SHOWCASE_METRICS[cardDensity(games.length)];
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${metrics.columns}, minmax(0, 1fr))`,
        gap: metrics.gridGap,
      }}
    >
      {games.map((game, index) => (
        <Card
          key={game.id}
          variant={index === 0 ? "L" : "Malt"}
          tilt={index === 0 ? -1.5 : 1}
          style={{
            padding: metrics.padding,
            display: "flex",
            flexDirection: "column",
            gap: metrics.gap,
            gridColumn: takesWholeRow(index, games.length) ? "1 / -1" : undefined,
          }}
        >
          {index === 0 ? (
            <Tape left={230} top={-22} width={180} height={44} rotate={-3} />
          ) : null}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <Marker size={metrics.name}>{gameName(t, game.id, game.name)}</Marker>
            <Avatar id={game.avatar} size={metrics.avatar} />
          </div>
          {metrics.blurb === null ? null : (
            <div style={{ fontSize: metrics.blurb, lineHeight: metrics.blurbLineHeight }}>
              {gameLandingBlurb(t, game.id, game.blurb)}
            </div>
          )}
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: "var(--opg-ink-secondary)",
            }}
          >
            {format(playersRangeTemplate, {
              min: game.minPlayers,
              max: game.maxPlayers,
              minutes: game.minutes,
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}

function StepsRow({
  t,
  games,
}: {
  t: Dictionary["landing"];
  games: readonly LandingGame[];
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        gap: 32,
      }}
    >
      {steps(t, games).map((step) => (
        <StickyNote
          key={step.n}
          tilt={step.tilt}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            padding: "22px 28px",
          }}
        >
          <Marker size={64} style={{ lineHeight: 1 }}>
            {step.n}
          </Marker>
          <div style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.25 }}>
            {step.text}
          </div>
        </StickyNote>
      ))}
    </div>
  );
}

function LandingFooter({ t }: { t: Dictionary["landing"] }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 20,
        fontSize: 30,
        fontWeight: 700,
      }}
    >
      <a
        className="opg-link"
        href={GITHUB_URL}
        target="_blank"
        rel="noreferrer"
      >
        {t.openSourceOnGitHub}
      </a>
      <div style={{ color: "var(--opg-muted)" }}>·</div>
      <Link to="/privacy" className="opg-link">
        {t.privacy}
      </Link>
      <div style={{ color: "var(--opg-muted)" }}>·</div>
      <Link to="/credits" className="opg-link">
        {t.credits}
      </Link>
    </div>
  );
}

export function TvLanding({ games = LANDING_GAMES }: { games?: readonly LandingGame[] }) {
  const { t } = useLocale();
  const { unlock } = useSound();
  const { locale } = useLocale();
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startRoom = async () => {
    setBusy(true);
    setError(null);
    try {
      const { code, hostToken } = await createRoom(true, locale);
      try {
        localStorage.setItem(`opg:host:${code}`, hostToken);
      } catch {
        setError(t.landing.errorStorageBlocked);
        return;
      }
      navigate(`/host/${code}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "full-tonight") {
        setFull(true);
      } else {
        setError(t.landing.errorGeneric);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStart = () => {
    // Inside the gesture: resumes the audio context before the async room call.
    unlock();
    void startRoom();
  };

  if (full) return <TvFullTonight />;

  return (
    <TvPage>
      <TvHeader variant="brand" actions={<ShowOnTvChip />} />

      <div
        style={{
          display: "grid",
          // The showcase's column widens once the roster needs a third row: at 1000px for the
          // hero, five games left each card about 340px, which wrapped every blurb and player
          // range one line further and put the three rows 39px past the stage's bottom edge.
          gridTemplateColumns:
            games.length > 4 ? "760px minmax(0, 1fr)" : "1000px minmax(0, 1fr)",
          gap: 72,
          flexGrow: 1,
          alignItems: "center",
        }}
      >
        <LandingHero busy={busy} error={error} onStart={handleStart} t={t.landing} />
        <GameShowcase games={games} playersRangeTemplate={t.lobby.playersRange} />
      </div>

      <StepsRow t={t.landing} games={games} />

      <LandingFooter t={t.landing} />
    </TvPage>
  );
}
