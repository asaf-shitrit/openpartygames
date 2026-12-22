// TV reveal: the 12-second, beat-by-beat Imposter unmasking. Everything is derived from the
// moment, so a device that reloads mid-reveal lands on the settled state with no slam or replay.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type {
  Beat,
  CueId,
  CueOptions,
  Moment,
  ServerClock,
  SpotlightTarget,
} from "@opg/ui";
import {
  anchorAt,
  Avatar,
  Card,
  fitTextSize,
  formatPoints,
  FxIn,
  Highlight,
  Marker,
  playFx,
  reached,
  SlamStamp,
  Spotlight,
  StickyNote,
  TallyScratch,
  useBeatEntries,
  useCue,
  useMoment,
  useReducedMotion,
} from "@opg/ui";
import { format, pickPluralByCount, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import { POINTS_PER_WORD, REVEAL_MS, type ImposterHostView } from "../state";
import { revealOutcome, topVoted } from "../rules";
import type { RevealOutcome } from "../rules";
import {
  hostRevealBeats,
  marksDrawn,
  marksForTarget,
  scratchOrder,
} from "./reveal-timeline";
import type { ScratchMark } from "./reveal-timeline";

const TILTS = [-1.5, 1, -1, 1.5, -1, 2];
const ROOT: CSSProperties = {
  position: "relative",
  flexGrow: 1,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  gap: 24,
};
const CAPTION: CSSProperties = {
  fontSize: 44,
  fontWeight: 700,
  color: "var(--opg-ink-secondary)",
};
const HIDDEN: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};
/** The measured slot around each tile: it owns the flex sizing so the spotlight can find it. */
const TILE_SLOT: CSSProperties = {
  flex: "1 1 0",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
};

/** The unmasked imposter's slot: wider than the rest, and lifted off their baseline. */
const BIG_TILE_WIDTH = 360;
const COMPACT_BIG_TILE_WIDTH = 320;
const BIG_TILE_LIFT = 40;

function slotStyle(big: boolean, compact: boolean): CSSProperties {
  if (!big) return TILE_SLOT;
  return {
    ...TILE_SLOT,
    flex: `0 0 ${compact ? COMPACT_BIG_TILE_WIDTH : BIG_TILE_WIDTH}px`,
    marginBottom: BIG_TILE_LIFT,
  };
}

const TILE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 10,
  padding: "22px 12px 20px",
};

function findPlayer(
  players: PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (!id) return null;
  return players.find((player) => player.id === id) ?? null;
}

function nameOf(t: Dictionary, players: PlayerSummary[], id: PlayerId | null): string {
  return findPlayer(players, id)?.name ?? t.common.someone;
}

function avatarOf(players: PlayerSummary[], id: PlayerId | null) {
  return findPlayer(players, id)?.avatar ?? null;
}

function avatarLabel(t: Dictionary, players: PlayerSummary[], id: PlayerId | null): string {
  return format(t.imposter.avatarAlt, { name: nameOf(t, players, id) });
}

interface RevealPlan {
  tally: Record<PlayerId, PlayerId[]>;
  order: ScratchMark[];
  topIds: PlayerId[];
  outcome: RevealOutcome;
  beats: Beat[];
}

function revealPlan(view: ImposterHostView): RevealPlan {
  const tally = view.tally ?? {};
  // The frozen roster: a kick mid-reveal must not move the marks or the verdict.
  const roster = view.revealPlayerIds ?? view.playerIds;
  const outcome = revealOutcome(tally, view.imposterId, roster);
  const order = scratchOrder(tally, roster);
  return {
    tally,
    order,
    topIds: topVoted(tally, roster),
    outcome,
    beats: hostRevealBeats(outcome, order.length),
  };
}

/** Circle centers and radii of the top-voted tiles, in the positioned root's px space. */
export function measureTargets(
  root: HTMLElement | null,
  ids: readonly PlayerId[],
): SpotlightTarget[] {
  if (root === null) return [];
  const targets: SpotlightTarget[] = [];
  for (const id of ids) {
    const el = root.querySelector(`[data-tile-id="${id}"]`);
    if (!(el instanceof HTMLElement)) continue;
    targets.push({
      id,
      x: el.offsetLeft + el.offsetWidth / 2,
      y: el.offsetTop + el.offsetHeight / 2,
      radius: Math.max(el.offsetWidth, el.offsetHeight) / 2 + 24,
    });
  }
  return targets;
}

/** Wobbles the top-voted tiles once, on the live suspense beat. */
export function wobbleTiles(
  root: HTMLElement | null,
  ids: readonly PlayerId[],
  reduced: boolean,
): void {
  if (root === null) return;
  for (const id of ids) {
    const el = root.querySelector(`[data-tile-id="${id}"]`);
    if (el instanceof HTMLElement) playFx(el, "wobble", reduced);
  }
}

function useSpotlightTargets(
  rootRef: RefObject<HTMLElement | null>,
  ids: readonly PlayerId[],
  on: boolean,
): SpotlightTarget[] {
  const [targets, setTargets] = useState<SpotlightTarget[]>([]);
  useLayoutEffect(() => {
    if (!on) return undefined;
    setTargets(measureTargets(rootRef.current, ids));
    return undefined;
  }, [on, ids, rootRef]);
  return targets;
}

function cueOptions(cue: CueId): CueOptions | undefined {
  if (cue === "drumroll") return { durationMs: 2500 };
  return undefined;
}

interface Stage {
  introLive: boolean;
  suspense: boolean;
  verdictReached: boolean;
  unmask: boolean;
  next: boolean;
  verdictLive: boolean;
  unmaskLive: boolean;
  nextLive: boolean;
}

function isLive(moment: Moment, id: string): boolean {
  return moment.live && moment.beatId === id;
}

function stageFromMoment(moment: Moment, beats: readonly Beat[]): Stage {
  return {
    introLive: isLive(moment, "intro"),
    suspense: reached(moment, beats, "suspense"),
    verdictReached: reached(moment, beats, "verdict"),
    unmask: reached(moment, beats, "unmask"),
    next: reached(moment, beats, "next"),
    verdictLive: isLive(moment, "verdict"),
    unmaskLive: isLive(moment, "unmask"),
    nextLive: isLive(moment, "next"),
  };
}

interface TileStamp {
  id: PlayerId;
  text: string;
  shake: "big" | "small" | "none";
  live: boolean;
}

interface VerdictView {
  highlightedId: PlayerId | null;
  footprintsId: PlayerId | null;
  stamps: TileStamp[];
  centered: string | null;
}

interface VerdictArgs {
  t: Dictionary;
  outcome: RevealOutcome;
  imposterId: PlayerId | null;
  verdict: boolean;
  unmask: boolean;
  verdictLive: boolean;
  unmaskLive: boolean;
}

function centeredText(t: Dictionary, outcome: RevealOutcome, verdict: boolean): string | null {
  if (!verdict) return null;
  if (outcome.kind === "tie") return t.imposter.reveal.itsATie;
  if (outcome.kind === "no-votes") return t.imposter.reveal.noVotesBang;
  return null;
}

/** The imposter tile highlights at the verdict when caught, otherwise at the unmask. */
function highlightedId(args: VerdictArgs): PlayerId | null {
  if (args.outcome.kind === "caught") {
    if (args.verdict) return args.imposterId;
    return null;
  }
  if (args.unmask) return args.imposterId;
  return null;
}

/** The footprints appear beside the real imposter's tile once the unmask lands. */
function footprintsId(args: VerdictArgs): PlayerId | null {
  if (args.outcome.kind === "caught") return null;
  if (args.unmask) return args.imposterId;
  return null;
}

function caughtStamps(args: VerdictArgs): TileStamp[] {
  if (!args.verdict || args.imposterId === null) return [];
  return [
    {
      id: args.imposterId,
      text: args.t.imposter.reveal.imposterBadge,
      shake: "big",
      live: args.verdictLive,
    },
  ];
}

function escapedStamps(args: VerdictArgs): TileStamp[] {
  const stamps: TileStamp[] = [];
  if (args.verdict && args.outcome.kind === "wrong") {
    stamps.push({
      id: args.outcome.accusedId,
      text: args.t.imposter.reveal.notImposter,
      shake: "small",
      live: args.verdictLive,
    });
  }
  if (args.unmask && args.imposterId !== null) {
    stamps.push({
      id: args.imposterId,
      text: args.t.imposter.reveal.imposterBadge,
      shake: "none",
      live: args.unmaskLive,
    });
  }
  return stamps;
}

function tileStamps(args: VerdictArgs): TileStamp[] {
  if (args.outcome.kind === "caught") return caughtStamps(args);
  return escapedStamps(args);
}

function verdictView(args: VerdictArgs): VerdictView {
  return {
    highlightedId: highlightedId(args),
    footprintsId: footprintsId(args),
    stamps: tileStamps(args),
    centered: centeredText(args.t, args.outcome, args.verdict),
  };
}

/** One of the four verdict sentences read out to screen readers at the verdict beat. */
export function verdictSentence(
  t: Dictionary,
  outcome: RevealOutcome,
  imposterId: PlayerId | null,
  players: PlayerSummary[],
): string {
  const imposter = nameOf(t, players, imposterId);
  const r = t.imposter.reveal;
  if (outcome.kind === "caught") return format(r.verdictCaught, { name: imposter });
  if (outcome.kind === "wrong") {
    const accused = nameOf(t, players, outcome.accusedId);
    return format(r.verdictWrong, { accused, name: imposter });
  }
  if (outcome.kind === "tie") return format(r.verdictTie, { name: imposter });
  return format(r.verdictNoVotes, { name: imposter });
}

function tileStyle(highlighted: boolean): CSSProperties {
  if (!highlighted) return TILE;
  return {
    ...TILE,
    gap: 12,
    padding: "48px 16px 24px",
    border: "5px solid var(--opg-ink)",
  };
}

/** Dotted doodle footprints left behind by an imposter who slipped away. */
function Footprints() {
  return (
    <svg width={140} height={70} viewBox="0 0 140 70" aria-hidden="true">
      <g
        fill="none"
        stroke="var(--opg-ink)"
        strokeWidth={5}
        strokeLinecap="round"
        strokeDasharray="10 8"
      >
        <path d="M4 56c10-16 26-26 42-26" />
        <path d="M56 44c12-12 26-18 42-14" />
      </g>
      <g fill="var(--opg-ink)">
        <ellipse cx="16" cy="60" rx="12" ry="8" />
        <ellipse cx="112" cy="34" rx="12" ry="8" />
      </g>
    </svg>
  );
}

function VoterAvatar({
  players,
  id,
  size,
  live,
}: {
  players: PlayerSummary[];
  id: PlayerId;
  size: number;
  live: boolean;
}) {
  const { t } = useLocale();
  return (
    <FxIn live={live} preset="pop" style={{ display: "inline-flex" }}>
      <Avatar
        id={avatarOf(players, id)}
        size={size}
        alt={avatarLabel(t, players, id)}
      />
    </FxIn>
  );
}

/** White under the red ink, so a stamp reads where it crosses the tile's own border. */
const STAMP_PAPER: CSSProperties = { background: "var(--opg-card)" };

const LONG_STAMP_TEXT_LENGTH = 10;
const SHORT_STAMP_SIZE = 52;
const LONG_STAMP_SIZE = 40;

/** With more than six players a tile is about 200px wide, so stamps shrink to fit it. */
const COMPACT_SHORT_STAMP_SIZE = 38;
const COMPACT_LONG_STAMP_SIZE = 34;

function stampSizeFor(text: string, compact: boolean): number {
  const long = text.length > LONG_STAMP_TEXT_LENGTH;
  if (compact) return long ? COMPACT_LONG_STAMP_SIZE : COMPACT_SHORT_STAMP_SIZE;
  return long ? LONG_STAMP_SIZE : SHORT_STAMP_SIZE;
}

/**
 * A long stamp ("Not the imposter") is wider than an ordinary tile: on one line it slides under
 * the imposter's bigger tile beside it, or off the stage from the first one. So it wraps inside
 * the tile's own width.
 */
function stampWraps(text: string): boolean {
  return text.length > LONG_STAMP_TEXT_LENGTH;
}

const WRAPPED_STAMP: CSSProperties = {
  ...STAMP_PAPER,
  whiteSpace: "normal",
  textAlign: "center",
  justifyContent: "center",
  padding: "2px 8px",
};

function TileStampBadge({
  stamp,
  shakeRef,
  compact,
}: {
  stamp: TileStamp;
  shakeRef: RefObject<HTMLElement | null>;
  compact: boolean;
}) {
  const wraps = stampWraps(stamp.text);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: wraps ? -56 : -38,
        display: "flex",
        justifyContent: "center",
        whiteSpace: wraps ? "normal" : "nowrap",
      }}
    >
      <SlamStamp
        live={stamp.live}
        shake={stamp.shake}
        shakeRef={shakeRef}
        size={stampSizeFor(stamp.text, compact)}
        style={wraps ? WRAPPED_STAMP : STAMP_PAPER}
      >
        {stamp.text}
      </SlamStamp>
    </div>
  );
}

interface RevealTileProps {
  id: PlayerId;
  index: number;
  voters: PlayerId[];
  order: readonly ScratchMark[];
  drawn: number;
  compact: boolean;
  highlighted: boolean;
  footprints: boolean;
  stamp: TileStamp | null;
  live: boolean;
  players: PlayerSummary[];
  shakeRef: RefObject<HTMLElement | null>;
}

function voteLabel(t: Dictionary, shown: number): string {
  return format(pickPluralByCount(shown, t.imposter.reveal.votes), { count: shown });
}

interface TallyLook {
  stacked: boolean;
  fontSize: number;
  gap: number;
}

/** Past this many marks the big tile's larger label no longer fits beside them. */
const BIG_TALLY_MAX = 4;

/**
 * Scratches beside the label need ~290px for seven votes, which a compact (200px) tile cannot
 * give: the label wrapped past the tile. Compact tiles stack the label under the scratches.
 */
function tallyLook(count: number, compact: boolean, big: boolean): TallyLook {
  if (!big) return { stacked: compact, fontSize: 36, gap: 12 };
  if (count <= BIG_TALLY_MAX) return { stacked: false, fontSize: 44, gap: 14 };
  return { stacked: compact, fontSize: 36, gap: 14 };
}

function tallyRowStyle(look: TallyLook): CSSProperties {
  const row: CSSProperties = { display: "flex", alignItems: "center" };
  if (!look.stacked) return { ...row, height: 60, gap: look.gap };
  return { ...row, height: 100, flexDirection: "column", justifyContent: "center", gap: 4 };
}

function TallyRow({ count, shown, look }: { count: number; shown: number; look: TallyLook }) {
  const { t } = useLocale();
  return (
    <div style={tallyRowStyle(look)}>
      <TallyScratch count={count} drawn={shown} size={50} label={voteLabel(t, shown)} />
      <div style={{ fontSize: look.fontSize, fontWeight: 700, lineHeight: 1 }}>
        {voteLabel(t, shown)}
      </div>
    </div>
  );
}

interface VoterLook {
  /** How many avatars the row holds before the rest become "+N". */
  cap: number;
  avatar: number;
}

/** Seven voters is the most one tile can take, and the big tile fits them all once they shrink. */
function voterLook(count: number, compact: boolean, big: boolean): VoterLook {
  if (big) return { cap: 7, avatar: count > 4 ? 34 : 48 };
  // Four avatars plus a "+N" are wider than a compact tile.
  return { cap: compact ? 3 : 4, avatar: 40 };
}

/** The longest list of names each tile holds on one line at 28px, the TV's floor. */
const BIG_NAMES_MAX = 20;
const SINGLE_NAME_MAX = 10;
const COMPACT_SINGLE_NAME_MAX = 7;

/** A lone voter's name, beside their avatar on an ordinary tile. Null when it would not fit. */
export function loneVoterName(names: readonly string[], compact: boolean): string | null {
  const [name] = names;
  if (name === undefined || names.length > 1) return null;
  return name.length <= (compact ? COMPACT_SINGLE_NAME_MAX : SINGLE_NAME_MAX) ? name : null;
}

/** Every voter's name, under their avatars on the big tile. Null when they would not fit. */
export function voterNamesLine(names: readonly string[]): string | null {
  const line = names.join(", ");
  return line.length > 0 && line.length <= BIG_NAMES_MAX ? line : null;
}

function VoterName({ children, muted = false }: { children: string; muted?: boolean }) {
  return (
    <div
      style={{
        fontSize: 28,
        fontWeight: 700,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        color: muted ? "var(--opg-ink-secondary)" : undefined,
      }}
    >
      {children}
    </div>
  );
}

function VoterRow({
  voters,
  shown,
  live,
  players,
  compact,
  big,
}: {
  voters: PlayerId[];
  shown: number;
  live: boolean;
  players: PlayerSummary[];
  compact: boolean;
  big: boolean;
}) {
  const { t } = useLocale();
  const { cap, avatar } = voterLook(voters.length, compact, big);
  const names = voters.slice(0, shown).map((id) => nameOf(t, players, id));
  const lone = big ? null : loneVoterName(names, compact);
  const line = big ? voterNamesLine(names) : null;
  return (
    <>
      <div style={{ height: big ? 48 : 44, display: "flex", alignItems: "center", gap: 6 }}>
        {voters.slice(0, Math.min(shown, cap)).map((voterId) => (
          <VoterAvatar key={voterId} players={players} id={voterId} size={avatar} live={live} />
        ))}
        {lone === null ? null : <VoterName>{lone}</VoterName>}
        {shown > cap ? (
          <div style={{ fontSize: 28, fontWeight: 700 }}><bdi dir="ltr">+{shown - cap}</bdi></div>
        ) : null}
      </div>
      {line === null ? null : <VoterName muted>{line}</VoterName>}
    </>
  );
}

/** Past this many letters a name crowds the edges of a compact tile. */
const COMPACT_NAME_ROOMY_MAX = 8;
/** Past this many letters a name at the big tile's own size runs out of the tile. */
const BIG_NAME_ROOMY_MAX = 9;

interface FaceLook {
  avatar: number;
  name: number;
}

function faceLook(name: string, compact: boolean, big: boolean): FaceLook {
  if (!big) {
    const tight = compact && name.length > COMPACT_NAME_ROOMY_MAX;
    return { avatar: compact ? 88 : 110, name: tight ? 30 : 36 };
  }
  return { avatar: compact ? 130 : 170, name: name.length > BIG_NAME_ROOMY_MAX ? 36 : 48 };
}

function RevealTile(props: RevealTileProps) {
  const { t } = useLocale();
  const { id, index, voters, order, drawn, compact, live } = props;
  const shown = marksForTarget(order, id, drawn);
  const big = props.highlighted;
  const name = nameOf(t, props.players, id);
  const face = faceLook(name, compact, big);
  return (
    <div data-tile-id={id} data-big={big} style={slotStyle(big, compact)}>
      <Card
        variant={index % 2 === 0 ? "M" : "Malt"}
        tilt={TILTS[index % TILTS.length]}
        background={props.highlighted ? "var(--opg-highlight-soft)" : undefined}
        style={tileStyle(props.highlighted)}
        className="opg-reveal-tile"
      >
        <Avatar
          id={avatarOf(props.players, id)}
          size={face.avatar}
          alt={avatarLabel(t, props.players, id)}
        />
        <div
          style={{
            maxWidth: "100%",
            fontSize: face.name,
            fontWeight: 700,
            lineHeight: 1.1,
            textAlign: "center",
            overflowWrap: "anywhere",
          }}
        >
          {name}
        </div>
        <TallyRow
          count={voters.length}
          shown={shown}
          look={tallyLook(voters.length, compact, big)}
        />
        <VoterRow
          voters={voters}
          shown={shown}
          live={live}
          players={props.players}
          compact={compact}
          big={big}
        />
        {props.stamp === null ? null : (
          <TileStampBadge
            stamp={props.stamp}
            shakeRef={props.shakeRef}
            compact={compact && !big}
          />
        )}
        {props.footprints ? (
          <div style={{ position: "absolute", insetInlineEnd: -22, bottom: -22 }}>
            <FxIn live={props.live} preset="pop">
              <Footprints />
            </FxIn>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

interface RevealTileRowProps {
  view: ImposterHostView;
  plan: RevealPlan;
  drawn: number;
  live: boolean;
  players: PlayerSummary[];
  verdict: VerdictView;
  shakeRef: RefObject<HTMLElement | null>;
}

/**
 * The row is as tall as the imposter's tile will be, from the first beat, so nothing above or
 * below it moves when that tile grows.
 */
const TILE_ROW_HEIGHT = 550;

function RevealTileRow(props: RevealTileRowProps) {
  const { view, plan, players, verdict, shakeRef } = props;
  const compact = view.playerIds.length > 6;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: compact ? 16 : 24,
        minHeight: TILE_ROW_HEIGHT,
      }}
    >
      {view.playerIds.map((id, index) => (
        <RevealTile
          key={id}
          id={id}
          index={index}
          voters={plan.tally[id] ?? []}
          order={plan.order}
          drawn={props.drawn}
          compact={compact}
          highlighted={verdict.highlightedId === id}
          footprints={verdict.footprintsId === id}
          stamp={verdict.stamps.find((stamp) => stamp.id === id) ?? null}
          live={props.live}
          players={players}
          shakeRef={shakeRef}
        />
      ))}
    </div>
  );
}

/**
 * The line beside the title: "And the imposter is…" while the room waits, then the tie or
 * no-votes stamp. It sits next to the title rather than under it, so neither one costs the
 * tiles any height.
 */
function TitleAside({
  stage,
  verdict,
  shakeRef,
}: {
  stage: Stage;
  verdict: VerdictView;
  shakeRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useLocale();
  if (verdict.centered !== null) {
    return (
      <div data-testid="reveal-centered-verdict" style={{ display: "flex" }}>
        <SlamStamp
          live={stage.verdictLive}
          shake="small"
          shakeRef={shakeRef}
          size={64}
          style={STAMP_PAPER}
        >
          {verdict.centered}
        </SlamStamp>
      </div>
    );
  }
  // Once the imposter is stamped the sentence has its answer, and the caption steps aside.
  if (!stage.suspense || verdict.highlightedId !== null) return null;
  return (
    <div data-testid="reveal-caption" style={CAPTION}>
      {t.imposter.reveal.andImposterIs}
    </div>
  );
}

/** What the decoy word may take of the footer, so a long one leaves room for the note. */
const DECOY_WORD_WIDTH = 620;

function DecoyFooter({
  view,
  players,
  live,
}: {
  view: ImposterHostView;
  players: PlayerSummary[];
  live: boolean;
}) {
  const { t } = useLocale();
  const imposter = nameOf(t, players, view.imposterId);
  const word = view.decoyWord ?? "—";
  return (
    <FxIn live={live} preset="fadeIn">
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div style={{ minWidth: 0, fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}>
          {format(t.imposter.reveal.decoyWas, { name: imposter })}
        </div>
        <Highlight style={{ flexShrink: 0, padding: "0 14px" }}>
          <Marker size={fitTextSize(word, { max: 88, min: 48, widthPx: DECOY_WORD_WIDTH })}>
            {word}
          </Marker>
        </Highlight>
      </div>
    </FxIn>
  );
}

/** Reserved, so the decoy word and the note never move the tiles when they arrive. */
const FOOTER_RESERVED_HEIGHT = 108;

function UnmaskFooter({
  view,
  players,
  stage,
}: {
  view: ImposterHostView;
  players: PlayerSummary[];
  stage: Stage;
}) {
  return (
    <div
      data-testid="reveal-footer"
      style={{
        flex: "1 1 0",
        minWidth: 0,
        visibility: stage.unmask ? "visible" : "hidden",
      }}
    >
      {stage.unmask ? (
        <DecoyFooter view={view} players={players} live={stage.unmaskLive} />
      ) : null}
    </div>
  );
}

/** The sticky note text at the "next" beat: same words the TV and the no-TV stage both use. */
export function nextNoteText(
  t: Dictionary,
  view: ImposterHostView,
  players: PlayerSummary[],
): string {
  const imposter = nameOf(t, players, view.imposterId);
  return view.caught === true
    ? format(t.imposter.reveal.oneLastChance, { name: imposter })
    : format(t.imposter.reveal.slippedAwayPoints, {
        name: imposter,
        points: formatPoints(POINTS_PER_WORD * (view.pointsMultiplier ?? 1)),
      });
}

function NextNote({
  view,
  players,
  stage,
}: {
  view: ImposterHostView;
  players: PlayerSummary[];
  stage: Stage;
}) {
  const { t } = useLocale();
  const note = nextNoteText(t, view, players);
  return (
    <div
      data-testid="reveal-next-note"
      style={{
        flexShrink: 0,
        maxWidth: 660,
        visibility: stage.next ? "visible" : "hidden",
      }}
    >
      {stage.next ? (
        <FxIn live={stage.nextLive} preset="tapeOn">
          <StickyNote
            tilt={-2}
            style={{
              padding: "22px 32px",
              fontSize: 40,
              fontWeight: 700,
              lineHeight: 1.2,
            }}
          >
            {note}
          </StickyNote>
        </FxIn>
      ) : null}
    </div>
  );
}

/** Visually hidden sentence that states the verdict in words. */
function VerdictAnnouncer({
  view,
  players,
  outcome,
  verdict,
}: {
  view: ImposterHostView;
  players: PlayerSummary[];
  outcome: RevealOutcome;
  verdict: boolean;
}) {
  const { t } = useLocale();
  const text = verdict
    ? verdictSentence(t, outcome, view.imposterId, players)
    : "";
  return (
    <output aria-live="polite" style={HIDDEN}>
      {text}
    </output>
  );
}

interface RevealStageProps {
  view: ImposterHostView;
  players: PlayerSummary[];
  plan: RevealPlan;
  stage: Stage;
  drawn: number;
  live: boolean;
  targets: SpotlightTarget[];
  spotlightOn: boolean;
  verdict: VerdictView;
  shakeRef: RefObject<HTMLElement | null>;
}

function RevealStage(props: RevealStageProps) {
  const { t } = useLocale();
  const { view, players, plan, stage, verdict, shakeRef } = props;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
        <FxIn live={stage.introLive} preset="slideIn">
          <Marker size={96} level={1}>{t.imposter.reveal.votesAreIn}</Marker>
        </FxIn>
        <TitleAside stage={stage} verdict={verdict} shakeRef={shakeRef} />
      </div>
      <RevealTileRow
        view={view}
        plan={plan}
        drawn={props.drawn}
        live={props.live}
        players={players}
        verdict={verdict}
        shakeRef={shakeRef}
      />
      <Spotlight on={props.spotlightOn} targets={props.targets} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 48,
          minHeight: FOOTER_RESERVED_HEIGHT,
        }}
      >
        <UnmaskFooter view={view} players={players} stage={stage} />
        <NextNote view={view} players={players} stage={stage} />
      </div>
      <VerdictAnnouncer
        view={view}
        players={players}
        outcome={plan.outcome}
        verdict={stage.verdictReached}
      />
    </>
  );
}

export interface HostRevealProps {
  view: ImposterHostView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

export function HostReveal(props: HostRevealProps) {
  const { t } = useLocale();
  const plan = useMemo(() => revealPlan(props.view), [props.view]);
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const startedAt = anchorAt(props.timerStartedAt, props.deadline, REVEAL_MS);
  const moment = useMoment(plan.beats, startedAt, props.clock);
  const play = useCue();
  const stage = stageFromMoment(moment, plan.beats);
  const spotlightOn = stage.suspense && !stage.verdictReached;
  const targets = useSpotlightTargets(rootRef, plan.topIds, spotlightOn);
  const verdict = verdictView({
    t,
    outcome: plan.outcome,
    imposterId: props.view.imposterId,
    verdict: stage.verdictReached,
    unmask: stage.unmask,
    verdictLive: stage.verdictLive,
    unmaskLive: stage.unmaskLive,
  });

  useBeatEntries(plan.beats, moment, (beat) => {
    if (beat.cue !== undefined) play(beat.cue, cueOptions(beat.cue));
    if (beat.id === "suspense") {
      wobbleTiles(rootRef.current, plan.topIds, reduced);
    }
  });

  return (
    <div ref={rootRef} style={ROOT}>
      <RevealStage
        view={props.view}
        players={props.players}
        plan={plan}
        stage={stage}
        drawn={marksDrawn(plan.beats, moment)}
        live={moment.live}
        targets={targets}
        spotlightOn={spotlightOn}
        verdict={verdict}
        shakeRef={rootRef}
      />
    </div>
  );
}
