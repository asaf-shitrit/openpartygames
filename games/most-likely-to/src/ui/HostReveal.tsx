// TV reveal: the 12-second, beat-by-beat Most Likely To unmasking. Everything is derived from
// the moment, so a device that reloads mid-reveal lands on the settled state with no replay.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import type { PlayerId, PlayerSummary } from "@opg/protocol";
import type {
  Beat,
  CueHandle,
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
  formatPoints,
  FxIn,
  Marker,
  reached,
  SlamStamp,
  Spotlight,
  StickyNote,
  TallyScratch,
  useBeatEntries,
  useCue,
  useMoment,
} from "@opg/ui";
import { format, joinNamesAnd, pickPluralByCount, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type { MltHostView, MltOutcome, MltReveal } from "../state";
import { POINTS_PER_MATCH, REVEAL_MS } from "../state";
import { avatarOf, isCompactRow, nameOf, PromptLine, tileNameSize } from "./common";
import {
  hostRevealBeats,
  marksDrawn,
  marksForTarget,
  scratchOrder,
  spotlightIds,
} from "./reveal-timeline";
import type { ScratchMark } from "./reveal-timeline";

const TILTS = [-1.5, 1, -1, 1.5, -1, 2];
const ROOT: CSSProperties = {
  position: "relative",
  flexGrow: 1,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  gap: 18,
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
const TILE_SLOT: CSSProperties = {
  flex: "1 1 0",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
};
const TILE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  flexGrow: 1,
  gap: 8,
  padding: "26px 12px 18px",
};
const TILE_NAME: CSSProperties = {
  flexGrow: 1,
  maxWidth: "100%",
  display: "flex",
  alignItems: "center",
  fontWeight: 700,
  lineHeight: 1.1,
  textAlign: "center",
};

const FALLBACK_REVEAL: MltReveal = {
  playerIds: [],
  tally: {},
  outcome: { kind: "no-votes" },
  matchedIds: [],
};

function avatarLabel(t: Dictionary, players: PlayerSummary[], id: PlayerId): string {
  return format(t.mostLikelyTo.avatarAlt, {
    name: nameOf(players, id, t.common.someone),
  });
}

interface RevealPlan {
  order: ScratchMark[];
  beats: Beat[];
  spotlightTargetIds: PlayerId[];
}

function revealPlan(reveal: MltReveal): RevealPlan {
  const order = scratchOrder(reveal.tally, reveal.playerIds);
  return {
    order,
    beats: hostRevealBeats(reveal.outcome, order.length),
    spotlightTargetIds: spotlightIds(reveal.outcome),
  };
}

/** Circle centers and radii of the spotlighted tiles, in the positioned root's px space. */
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

/** Plays a beat's cue, if it has one. Exported so its branches are tested directly. */
export function fireCue(
  play: (cue: CueId, options?: CueOptions) => CueHandle,
  beat: Beat,
): void {
  if (beat.cue === undefined) return;
  play(beat.cue, cueOptions(beat.cue));
}

interface Stage {
  introLive: boolean;
  suspenseReached: boolean;
  verdictReached: boolean;
  verdictLive: boolean;
  pointsReached: boolean;
  nextReached: boolean;
  nextLive: boolean;
}

function isLive(moment: Moment, id: string): boolean {
  return moment.live && moment.beatId === id;
}

function stageFromMoment(moment: Moment, beats: readonly Beat[]): Stage {
  return {
    introLive: isLive(moment, "intro"),
    suspenseReached: reached(moment, beats, "suspense"),
    verdictReached: reached(moment, beats, "verdict"),
    verdictLive: isLive(moment, "verdict"),
    pointsReached: reached(moment, beats, "points"),
    nextReached: reached(moment, beats, "next"),
    nextLive: isLive(moment, "next"),
  };
}

/** The stamp word for each outcome. */
export function verdictStampText(t: Dictionary, outcome: MltOutcome): string {
  if (outcome.kind === "picked") return t.mostLikelyTo.mostLikely;
  if (outcome.kind === "tie") return t.mostLikelyTo.itsATie;
  if (outcome.kind === "split") return t.mostLikelyTo.noClearPick;
  return t.mostLikelyTo.noVotesBang;
}

/** Who must explain themselves, or the stamp text itself when nobody is on the hook. */
export function explainLine(
  t: Dictionary,
  outcome: MltOutcome,
  players: PlayerSummary[],
): string {
  if (outcome.kind === "picked") {
    return format(t.mostLikelyTo.explainYourself, {
      name: nameOf(players, outcome.pickedId, t.common.someone),
    });
  }
  if (outcome.kind === "tie") {
    const names = outcome.tiedIds.map((id) => nameOf(players, id, t.common.someone));
    return format(t.mostLikelyTo.explainYourselves, {
      names: joinNamesAnd(t.common, names),
    });
  }
  return verdictStampText(t, outcome);
}

/** The polite aria-live sentence read out at the verdict beat. */
export function verdictSentence(
  t: Dictionary,
  outcome: MltOutcome,
  players: PlayerSummary[],
): string {
  const stamp = verdictStampText(t, outcome);
  const caption = explainLine(t, outcome, players);
  return stamp === caption ? stamp : `${stamp} ${caption}`;
}

/** The 9.0s points line: who read the room, or a miss line when nobody matched. */
export function pointsLine(
  t: Dictionary,
  matchedIds: readonly PlayerId[],
  players: PlayerSummary[],
  multiplier: number,
): string {
  if (matchedIds.length === 0) return t.mostLikelyTo.nobodyReadRoom;
  const points = formatPoints(POINTS_PER_MATCH * multiplier);
  const names = matchedIds.map((id) => nameOf(players, id, t.common.someone));
  if (names.length === 1) {
    return format(t.mostLikelyTo.readRoomOne, { name: names[0] ?? "", points });
  }
  return format(t.mostLikelyTo.readRoomMany, { points, names: joinNamesAnd(t.common, names) });
}

/** The 10.5s sticky note: the final round points ahead to scores instead of the next prompt. */
export function nextNoteText(
  t: Dictionary,
  roundNumber: number,
  roundCount: number,
): string {
  return roundNumber === roundCount
    ? t.mostLikelyTo.finalScoresNext
    : t.mostLikelyTo.nextPromptComing;
}

interface TileStamp {
  id: PlayerId;
  text: string;
  live: boolean;
}

interface VerdictView {
  tileStamp: TileStamp | null;
  centeredStamp: string | null;
  caption: string | null;
}

interface VerdictArgs {
  outcome: MltOutcome;
  verdictReached: boolean;
  verdictLive: boolean;
  players: PlayerSummary[];
  t: Dictionary;
}

function pickedVerdictView(args: VerdictArgs, pickedId: PlayerId): VerdictView {
  return {
    tileStamp: {
      id: pickedId,
      text: verdictStampText(args.t, args.outcome),
      live: args.verdictLive,
    },
    centeredStamp: null,
    caption: explainLine(args.t, args.outcome, args.players),
  };
}

function otherVerdictView(args: VerdictArgs): VerdictView {
  const stamp = verdictStampText(args.t, args.outcome);
  const caption = explainLine(args.t, args.outcome, args.players);
  return {
    tileStamp: null,
    centeredStamp: stamp,
    caption: caption === stamp ? null : caption,
  };
}

function verdictView(args: VerdictArgs): VerdictView {
  if (!args.verdictReached) {
    return { tileStamp: null, centeredStamp: null, caption: null };
  }
  if (args.outcome.kind === "picked") {
    return pickedVerdictView(args, args.outcome.pickedId);
  }
  return otherVerdictView(args);
}

function VoterAvatar({
  players,
  id,
  size,
  live,
  t,
}: {
  players: PlayerSummary[];
  id: PlayerId;
  size: number;
  live: boolean;
  t: Dictionary;
}) {
  return (
    <FxIn live={live} preset="pop" style={{ display: "inline-flex" }}>
      <Avatar id={avatarOf(players, id)} size={size} alt={avatarLabel(t, players, id)} />
    </FxIn>
  );
}

function voteLabel(t: Dictionary, shown: number): string {
  return format(pickPluralByCount(shown, t.mostLikelyTo.votes), { count: shown });
}

function TallyRow({ count, shown, t }: { count: number; shown: number; t: Dictionary }) {
  return (
    // Marks over the count, not beside it: eight tiles leave no room for five marks and
    // "5 votes" on one line, nor does six in Hebrew. The mark row keeps its height when empty.
    <>
      <div style={{ height: 46, display: "flex", alignItems: "center" }}>
        <TallyScratch count={count} drawn={shown} size={46} label={voteLabel(t, shown)} />
      </div>
      <div style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.2, whiteSpace: "nowrap" }}>
        {voteLabel(t, shown)}
      </div>
    </>
  );
}

interface VoterLook {
  size: number;
  /** Avatars drawn before the rest become "+N". One more than this fits without the "+N". */
  max: number;
}

const ROOMY_VOTERS: VoterLook = { size: 42, max: 4 };
const COMPACT_VOTERS: VoterLook = { size: 36, max: 3 };

/** How many voter avatars to draw now; the rest of `shown` goes in the "+N". */
export function votersDrawn(total: number, shown: number, max: number): number {
  return total <= max + 1 ? shown : Math.min(shown, max);
}

function VoterRow({
  voters,
  shown,
  look,
  live,
  players,
  t,
}: {
  voters: PlayerId[];
  shown: number;
  look: VoterLook;
  live: boolean;
  players: PlayerSummary[];
  t: Dictionary;
}) {
  const visible = votersDrawn(voters.length, shown, look.max);
  return (
    <div style={{ height: 44, display: "flex", alignItems: "center", gap: 6 }}>
      {voters.slice(0, visible).map((voterId) => (
        <VoterAvatar key={voterId} players={players} id={voterId} size={look.size} live={live} t={t} />
      ))}
      {shown > visible ? (
        <div style={{ fontSize: 28, fontWeight: 700 }}><bdi dir="ltr">+{shown - visible}</bdi></div>
      ) : null}
    </div>
  );
}

const LONG_STAMP_TEXT_LENGTH = 10;
const SHORT_STAMP_SIZE = 52;
const LONG_STAMP_SIZE = 44;

function stampSizeFor(text: string): number {
  return text.length > LONG_STAMP_TEXT_LENGTH ? LONG_STAMP_SIZE : SHORT_STAMP_SIZE;
}

/** The stamp sits across the tile's top edge, so it needs paper of its own to be read against. */
const OPAQUE_STAMP: CSSProperties = { background: "var(--opg-card)" };

function TileStampBadge({
  stamp,
  shakeRef,
}: {
  stamp: TileStamp;
  shakeRef: RefObject<HTMLElement | null>;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: -44,
        display: "flex",
        justifyContent: "center",
        whiteSpace: "nowrap",
      }}
    >
      <SlamStamp
        live={stamp.live}
        shake="big"
        shakeRef={shakeRef}
        size={stampSizeFor(stamp.text)}
        style={OPAQUE_STAMP}
      >
        {stamp.text}
      </SlamStamp>
    </div>
  );
}

function tileStyle(highlighted: boolean): CSSProperties {
  if (!highlighted) return TILE;
  return { ...TILE, border: "5px solid var(--opg-ink)" };
}

interface RevealTileProps {
  id: PlayerId;
  index: number;
  voters: PlayerId[];
  order: readonly ScratchMark[];
  drawn: number;
  playerCount: number;
  highlighted: boolean;
  stamp: TileStamp | null;
  live: boolean;
  players: PlayerSummary[];
  shakeRef: RefObject<HTMLElement | null>;
  t: Dictionary;
}

/** The pick grows a little and lies over its neighbours, whose edges its stamp crosses. */
function slotStyle(highlighted: boolean): CSSProperties {
  if (!highlighted) return TILE_SLOT;
  return { ...TILE_SLOT, zIndex: 1, transform: "scale(1.05)", transformOrigin: "50% 100%" };
}

function RevealTile(props: RevealTileProps) {
  const { id, index, voters, order, drawn, playerCount, live, players, t } = props;
  const compact = isCompactRow(playerCount);
  const shown = marksForTarget(order, id, drawn);
  const name = nameOf(players, id, t.common.someone);
  return (
    <div data-tile-id={id} style={slotStyle(props.highlighted)}>
      <Card
        variant={index % 2 === 0 ? "M" : "Malt"}
        tilt={TILTS[index % TILTS.length]}
        background={props.highlighted ? "var(--opg-highlight-soft)" : undefined}
        style={tileStyle(props.highlighted)}
      >
        <Avatar
          id={avatarOf(players, id)}
          size={compact ? 96 : 124}
          alt={avatarLabel(t, players, id)}
        />
        <div style={{ ...TILE_NAME, fontSize: tileNameSize(name, playerCount) }}>{name}</div>
        <TallyRow count={voters.length} shown={shown} t={t} />
        <VoterRow
          voters={voters}
          shown={shown}
          look={compact ? COMPACT_VOTERS : ROOMY_VOTERS}
          live={live}
          players={players}
          t={t}
        />
        {props.stamp === null ? null : (
          <TileStampBadge stamp={props.stamp} shakeRef={props.shakeRef} />
        )}
      </Card>
    </div>
  );
}

interface RevealTileRowProps {
  reveal: MltReveal;
  plan: RevealPlan;
  drawn: number;
  live: boolean;
  players: PlayerSummary[];
  highlightedIds: readonly PlayerId[];
  verdict: VerdictView;
  shakeRef: RefObject<HTMLElement | null>;
  t: Dictionary;
}

function RevealTileRow(props: RevealTileRowProps) {
  const { reveal, plan, players, verdict, shakeRef, t } = props;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        gap: 24,
      }}
    >
      {reveal.playerIds.map((id, index) => (
        <RevealTile
          key={id}
          id={id}
          index={index}
          voters={reveal.tally[id] ?? []}
          order={plan.order}
          drawn={props.drawn}
          playerCount={reveal.playerIds.length}
          highlighted={props.highlightedIds.includes(id)}
          stamp={verdict.tileStamp?.id === id ? verdict.tileStamp : null}
          live={props.live}
          players={players}
          shakeRef={shakeRef}
          t={t}
        />
      ))}
    </div>
  );
}

const VERDICT_RESERVED_HEIGHT = 92;
const CAPTION_RESERVED_HEIGHT = 66;
/** One line; eight long names take two, and the row grows rather than run under the note. */
const POINTS_RESERVED_HEIGHT = 48;
const NOTE_RESERVED_HEIGHT = 82;

function CenteredVerdict({
  text,
  live,
  shakeRef,
}: {
  text: string | null;
  live: boolean;
  shakeRef: RefObject<HTMLElement | null>;
}) {
  return (
    <div
      data-testid="reveal-centered-verdict"
      style={{
        height: VERDICT_RESERVED_HEIGHT,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        // Over the tied tiles, which grow towards it.
        position: "relative",
        zIndex: 2,
        visibility: text === null ? "hidden" : "visible",
      }}
    >
      {text === null ? null : (
        <SlamStamp live={live} shake="small" shakeRef={shakeRef} size={56} style={OPAQUE_STAMP}>
          {text}
        </SlamStamp>
      )}
    </div>
  );
}

const CAPTION_SIZE = 56;
const LONG_CAPTION_SIZE = 40;
const LONG_CAPTION_LENGTH = 48;

/** A four-way tie of long names is still one line at the smaller size, or two short ones. */
function captionSize(text: string): number {
  return text.length > LONG_CAPTION_LENGTH ? LONG_CAPTION_SIZE : CAPTION_SIZE;
}

function VerdictCaption({ text }: { text: string | null }) {
  return (
    <div
      data-testid="reveal-caption"
      style={{
        minHeight: CAPTION_RESERVED_HEIGHT,
        visibility: text === null ? "hidden" : "visible",
        textAlign: "center",
      }}
    >
      {text === null ? null : <Marker size={captionSize(text)}>{text}</Marker>}
    </div>
  );
}

function PointsLine({
  text,
  live,
}: {
  text: string | null;
  live: boolean;
}) {
  return (
    <div
      data-testid="reveal-points"
      style={{
        minHeight: POINTS_RESERVED_HEIGHT,
        visibility: text === null ? "hidden" : "visible",
      }}
    >
      {text === null ? null : (
        <FxIn live={live} preset="fadeIn">
          <div style={{ fontSize: 36, fontWeight: 700, lineHeight: 1.25, textAlign: "center" }}>
            {text}
          </div>
        </FxIn>
      )}
    </div>
  );
}

function NextNote({
  text,
  stage,
}: {
  text: string;
  stage: Stage;
}) {
  return (
    <div
      data-testid="reveal-next-note"
      style={{
        height: NOTE_RESERVED_HEIGHT,
        alignSelf: "center",
        visibility: stage.nextReached ? "visible" : "hidden",
      }}
    >
      {stage.nextReached ? (
        <FxIn live={stage.nextLive} preset="tapeOn">
          <StickyNote
            tilt={-2}
            style={{
              padding: "18px 32px",
              fontSize: 36,
              fontWeight: 700,
              lineHeight: 1.2,
            }}
          >
            {text}
          </StickyNote>
        </FxIn>
      ) : null}
    </div>
  );
}

/** Visually hidden sentence that states the verdict in words. */
function VerdictAnnouncer({
  outcome,
  players,
  verdictReached,
  t,
}: {
  outcome: MltOutcome;
  players: PlayerSummary[];
  verdictReached: boolean;
  t: Dictionary;
}) {
  const text = verdictReached ? verdictSentence(t, outcome, players) : "";
  return (
    <output aria-live="polite" style={HIDDEN}>
      {text}
    </output>
  );
}

export interface HostRevealProps {
  view: MltHostView;
  players: PlayerSummary[];
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
}

export function HostReveal(props: HostRevealProps) {
  const { t } = useLocale();
  const reveal = props.view.reveal ?? FALLBACK_REVEAL;
  const plan = useMemo(() => revealPlan(reveal), [reveal]);
  const rootRef = useRef<HTMLDivElement>(null);
  const startedAt = anchorAt(props.timerStartedAt, props.deadline, REVEAL_MS);
  const moment = useMoment(plan.beats, startedAt, props.clock);
  const play = useCue();
  const stage = stageFromMoment(moment, plan.beats);
  const spotlightOn =
    stage.suspenseReached &&
    !stage.verdictReached &&
    plan.spotlightTargetIds.length > 0;
  const targets = useSpotlightTargets(
    rootRef,
    plan.spotlightTargetIds,
    spotlightOn,
  );
  const verdict = verdictView({
    outcome: reveal.outcome,
    verdictReached: stage.verdictReached,
    verdictLive: stage.verdictLive,
    players: props.players,
    t,
  });
  const highlightedIds = stage.verdictReached ? plan.spotlightTargetIds : [];

  useBeatEntries(plan.beats, moment, (beat) => fireCue(play, beat));

  return (
    <div ref={rootRef} style={ROOT}>
      <FxIn live={stage.introLive} preset="slideIn">
        <PromptLine prompt={props.view.prompt} size={46} level={1} />
      </FxIn>
      <CenteredVerdict
        text={verdict.centeredStamp}
        live={stage.verdictLive}
        shakeRef={rootRef}
      />
      <RevealTileRow
        reveal={reveal}
        plan={plan}
        drawn={marksDrawn(plan.beats, moment)}
        live={moment.live}
        players={props.players}
        highlightedIds={highlightedIds}
        verdict={verdict}
        shakeRef={rootRef}
        t={t}
      />
      <Spotlight on={spotlightOn} targets={targets} />
      <VerdictCaption text={stage.verdictReached ? verdict.caption : null} />
      <PointsLine
        text={
          stage.pointsReached
            ? pointsLine(t, reveal.matchedIds, props.players, props.view.pointsMultiplier ?? 1)
            : null
        }
        live={isLive(moment, "points")}
      />
      <NextNote
        text={nextNoteText(t, props.view.roundNumber, props.view.roundCount)}
        stage={stage}
      />
      <VerdictAnnouncer
        outcome={reveal.outcome}
        players={props.players}
        verdictReached={stage.verdictReached}
        t={t}
      />
    </div>
  );
}
