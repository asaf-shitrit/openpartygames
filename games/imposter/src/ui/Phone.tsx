// Phone screens for Imposter. Renders only the player's own view — never anyone's secret.
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import type { PlayerId, PlayerRoomView, PlayerSummary } from "@opg/protocol";
import type { ServerClock } from "@opg/ui";
import {
  Avatar,
  Button,
  Card,
  FlipCard,
  Highlight,
  Icon,
  Marker,
  PhaseEnter,
  PhoneScreen,
  phoneRoomCode,
  fitTextSize,
  PhoneStrip,
  PRESSABLE_CLASS,
  StickyNote,
  Timer,
  useBuzz,
} from "@opg/ui";
import { doubledRoundsLeft } from "@opg/sdk";
import { format, useLocale } from "@opg/i18n";
import type { Dictionary } from "@opg/i18n";
import type {
  ImposterAction,
  ImposterHostView,
  ImposterPhase,
  ImposterPlayerView,
} from "../state";
import { GuessView, GuessWaiting } from "./PhoneLastChance";
import { PhoneReveal } from "./PhoneReveal";
import { PhoneResult } from "./PhoneResult";
import { StageClues } from "./stage/Clues";
import { StageDiscuss } from "./stage/Discuss";
import { StageVote } from "./stage/Vote";
import { StageWordCheck } from "./stage/WordCheck";

function findPlayer(
  players: PlayerSummary[],
  id: PlayerId | null,
): PlayerSummary | null {
  if (!id) return null;
  return players.find((player) => player.id === id) ?? null;
}

function nameOf(players: PlayerSummary[], id: PlayerId | null, someone: string): string {
  return findPlayer(players, id)?.name ?? someone;
}

function avatarOf(players: PlayerSummary[], id: PlayerId | null) {
  return findPlayer(players, id)?.avatar ?? null;
}

function displayName(me: PlayerSummary | null): string {
  return me?.name ?? "?";
}

function avatarAlt(t: Dictionary, me: PlayerSummary | null): string | undefined {
  return me === null ? undefined : format(t.imposter.avatarAlt, { name: me.name });
}

/** The result phase's own progress label: "Word N of M", or a heads-up on the last word. */
function resultProgress(t: Dictionary, view: ImposterPlayerView): string {
  if (view.wordNumber >= view.wordCount) return t.imposter.progress.finalScoresNext;
  return format(t.imposter.progress.wordOf, { number: view.wordNumber, count: view.wordCount });
}

function progressFor(t: Dictionary, view: ImposterPlayerView): string {
  const wordOf = format(t.imposter.progress.wordOf, {
    number: view.wordNumber,
    count: view.wordCount,
  });
  const byPhase = {
    "word-check": wordOf,
    clues: wordOf,
    discuss: t.imposter.progress.discuss,
    vote: t.imposter.progress.vote,
    reveal: t.imposter.progress.votesAreIn,
    "last-chance": t.imposter.progress.lastChance,
    result: resultProgress(t, view),
  } satisfies Record<ImposterPhase, string>;
  return byPhase[view.phase];
}

/**
 * The clue screens' label: the word, and the lap when there are two. A no-TV phone's stage says
 * the lap itself, beside the avatars it is about, so there the strip leaves it out.
 */
function cluesProgress(
  t: Dictionary,
  view: ImposterPlayerView,
  stage: ImposterHostView | null,
): string {
  const word = progressFor(t, view);
  if (view.clueLap === null || stage !== null) return word;
  // No-break spaces: on a narrow phone the lap moves to its own line whole, never "Lap 2 of / 2".
  const lap = format(t.imposter.clues.lapOf, view.clueLap).replaceAll(" ", "\u00a0");
  return `${word} · ${lap}`;
}

interface SectionProps {
  view: ImposterPlayerView;
  players: PlayerSummary[];
  me: PlayerSummary | null;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  send: (action: ImposterAction) => void;
  /** The host view, in a no-TV room only; null in a room with a shared screen. */
  stage: ImposterHostView | null;
}

export type { SectionProps };

function Strip({ progress, right }: { progress: string; right?: ReactNode }) {
  const { t } = useLocale();
  return <PhoneStrip gameName={t.imposter.title} progress={progress} right={right} />;
}

/** Position of the current speaker in the clue order, 1-based; 0 when nobody is speaking. */
function speakerTurnNumber(view: ImposterPlayerView): number {
  const speaker = view.currentSpeakerId;
  if (speaker === null) return 0;
  const index = view.clueOrder.indexOf(speaker);
  return index === -1 ? 0 : index + 1;
}

/** Replaces the countdown in the clue phase's timer slot: there is no deadline any more, so
 * this shows whose turn it is in the order instead of time left. */
function TurnPill({ view }: { view: ImposterPlayerView }) {
  const { t } = useLocale();
  return (
    <div
      style={{
        fontSize: 16,
        fontWeight: 700,
        padding: "6px 14px",
        border: "3px solid var(--opg-ink)",
        borderRadius: 999,
        background: "var(--opg-card)",
        whiteSpace: "nowrap",
      }}
    >
      {speakerTurnNumber(view)} {format(t.imposter.clues.turnOf, { count: view.clueOrder.length })}
    </div>
  );
}

/** The word-card strip's right slot: the clue phase has no deadline, so it shows the turn
 * position instead of the word-check countdown. */
function WordCardTimerSlot({
  view,
  deadline,
  clock,
}: {
  view: ImposterPlayerView;
  deadline: number | null;
  clock: ServerClock;
}) {
  if (view.phase === "clues") return <TurnPill view={view} />;
  return <Timer deadline={deadline} clock={clock} />;
}

/** The speaking player's own timer slot: same circular shape as the Timer it replaces, but
 * showing their position in the order instead of a countdown. */
function YourTurnBadge({ view }: { view: ImposterPlayerView }) {
  const { t } = useLocale();
  return (
    <div
      style={{
        width: 120,
        height: 120,
        marginTop: 8,
        borderRadius: "50%",
        border: "4px solid var(--opg-ink)",
        background: "var(--opg-highlight-soft)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      }}
    >
      <div style={{ fontSize: 44, fontWeight: 700, lineHeight: 1 }}>
        {speakerTurnNumber(view)}
      </div>
      <div style={{ fontSize: 16, fontWeight: 700 }}>
        {format(t.imposter.clues.turnOf, { count: view.clueOrder.length })}
      </div>
    </div>
  );
}

function hideLabels(t: Dictionary) {
  return {
    full: { shown: t.imposter.wordPanel.hideWord, hidden: t.imposter.wordPanel.showWord },
    compact: { shown: t.imposter.wordPanel.hideShort, hidden: t.imposter.wordPanel.showShort },
  };
}

function hideLabel(t: Dictionary, hidden: boolean, compact: boolean): string {
  const labels = compact ? hideLabels(t).compact : hideLabels(t).full;
  return hidden ? labels.hidden : labels.shown;
}

function hideDims(compact: boolean) {
  if (compact) {
    return { height: 44, padding: "0 14px", fontSize: 17, iconSize: 20 };
  }
  return { height: 56, padding: "0 22px", fontSize: 19, iconSize: 22 };
}

function HideButton({
  hidden,
  onToggle,
  compact = false,
}: {
  hidden: boolean;
  onToggle: () => void;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const dims = hideDims(compact);
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      onClick={onToggle}
      style={{
        minHeight: dims.height,
        padding: dims.padding,
        display: "flex",
        alignItems: "center",
        gap: 8,
        background: "var(--opg-ink)",
        color: "var(--opg-paper)",
        borderRadius: "var(--opg-radius-button)",
        fontSize: dims.fontSize,
        fontWeight: 700,
      }}
    >
      <Icon name="eye-off" size={dims.iconSize} color="var(--opg-paper)" />
      <span>{hideLabel(t, hidden, compact)}</span>
    </button>
  );
}

function MeTag({ me }: { me: PlayerSummary | null }) {
  const { t } = useLocale();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <Avatar id={me?.avatar ?? null} size={44} alt={avatarAlt(t, me)} />
      <div style={{ fontSize: 20, fontWeight: 700 }}>{displayName(me)}</div>
    </div>
  );
}

function meName(t: Dictionary, me: PlayerSummary | null): string {
  return me?.name ?? t.imposter.meFallback;
}

function meAvatarId(me: PlayerSummary | null) {
  return me?.avatar ?? null;
}

/** Avatar + name footer shared by the word and guess screens. */
function MeRow({ me }: { me: PlayerSummary | null }) {
  const { t } = useLocale();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <Avatar id={meAvatarId(me)} size={50} alt={avatarAlt(t, me)} />
      <div style={{ fontSize: 21, fontWeight: 700 }}>{meName(t, me)}</div>
    </div>
  );
}

function clueSubtitle(args: {
  t: Dictionary;
  view: ImposterPlayerView;
  players: PlayerSummary[];
  meId: PlayerId | null;
  myIndex: number;
  speakerIndex: number;
}): string {
  const { t, view, players, meId, myIndex, speakerIndex } = args;
  const c = t.imposter.clues;
  if (view.nextSpeakerId === meId) return c.upNextBang;
  if (myIndex > speakerIndex && myIndex > 0) {
    const before = nameOf(players, view.clueOrder[myIndex - 1] ?? null, t.common.someone);
    return format(c.upAfter, { name: before });
  }
  return c.clueIsIn;
}

interface ClueBannerCopy {
  title: string;
  sub: string;
}

function clueBannerCopy(args: {
  t: Dictionary;
  view: ImposterPlayerView;
  players: PlayerSummary[];
  meId: PlayerId | null;
}): ClueBannerCopy {
  const { t, view, players, meId } = args;
  const speakerId = view.currentSpeakerId;
  const speaker = findPlayer(players, speakerId);
  if (speaker === null || speakerId === null) {
    return {
      title: t.imposter.clues.readOnPhone,
      sub: t.imposter.clues.startingMoment,
    };
  }
  const myIndex = meId === null ? -1 : view.clueOrder.indexOf(meId);
  return {
    title: format(t.imposter.clues.giving, { name: speaker.name }),
    sub: clueSubtitle({
      t,
      view,
      players,
      meId,
      myIndex,
      speakerIndex: view.clueOrder.indexOf(speakerId),
    }),
  };
}

function ClueBanner({
  view,
  players,
  me,
}: {
  view: ImposterPlayerView;
  players: PlayerSummary[];
  me: PlayerSummary | null;
}) {
  const { t } = useLocale();
  const { title, sub } = clueBannerCopy({
    t,
    view,
    players,
    meId: me?.id ?? null,
  });
  return (
    <StickyNote
      tilt={-1.5}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
      }}
    >
      <Avatar id={avatarOf(players, view.currentSpeakerId)} size={48} />
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.25 }}>
          {title}
        </h1>
        <div style={{ fontSize: 17, fontWeight: 400, lineHeight: 1.25 }}>
          {sub}
        </div>
      </div>
    </StickyNote>
  );
}

interface WordPanelCopy {
  title: string;
  label: string;
  desc: string;
}

function wordPanelCopy(t: Dictionary, isImposter: boolean): WordPanelCopy {
  const p = t.imposter.wordPanel;
  if (isImposter) {
    return { title: p.imposterTitle, label: p.imposterLabel, desc: p.imposterDesc };
  }
  return { title: p.crewTitle, label: p.crewLabel, desc: p.crewDesc };
}

/** The word-check card's face-up content. Only mounted once the card is flipped, so the
 * word never touches the DOM before that. */
/**
 * The width the word has on the narrowest phone we support: 360px of screen, less the phone
 * column's 36px of padding, the card's 40px and the highlight's 20px. One size for every phone,
 * taken from the tightest one, so a word that fits here fits everywhere.
 */
const WORD_WIDTH_PX = 264;

/** Never shrink the word past this: below it, the word stops being the thing you look at. */
const WORD_MIN_SIZE = 28;

/** The clue screen's peek card shares its screen with a stage and an action. */
const COMPACT_WORD_SIZE = 48;

/** The biggest the word is allowed to be, before the word's own length is taken into account. */
function wordCeiling(compact: boolean, isImposter: boolean): number {
  if (compact) return COMPACT_WORD_SIZE;
  // The imposter's decoy is the one thing on their card, so it gets the larger of the two.
  return isImposter ? 72 : 56;
}

/**
 * The word panel in two shapes. Full, on the word-check card, is the whole briefing: what this
 * card is, the word, and what to do with it. Compact, on the clue screen, is the word and
 * nothing else — the briefing was read a phase ago, and a clue turn only needs the word, which
 * is also all the room a peek card beside a stage and an action has.
 */
function WordPanel({
  view,
  compact = false,
}: {
  view: ImposterPlayerView;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const isImposter = view.role === "imposter";
  const { title, label, desc } = wordPanelCopy(t, isImposter);
  const word = view.word ?? "—";
  const maxWordSize = wordCeiling(compact, isImposter);
  return (
    <div
      style={{
        flexGrow: 1,
        minHeight: 0,
        width: "100%",
        padding: "24px 20px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {/* Compact is the clue screen's peek card, a subsection under that screen's h1. Full is
          the face of the word-check card, which sits inside a button: a heading there is not
          exposed to a screen reader, so it stays a plain Marker. */}
      <Marker
        size={compact ? 22 : 27}
        color={isImposter ? "var(--opg-marker)" : undefined}
        level={compact ? 2 : undefined}
        style={{ transform: "rotate(-2deg)" }}
      >
        {title}
      </Marker>
      <div style={{ marginTop: "auto", fontSize: 19, fontWeight: 700 }}>
        {label}
      </div>
      <Highlight style={{ alignSelf: "flex-start", maxWidth: "100%", padding: "0 10px" }}>
        <Marker
          size={fitTextSize(word, {
            max: maxWordSize,
            min: WORD_MIN_SIZE,
            widthPx: WORD_WIDTH_PX,
          })}
          style={{ overflowWrap: "anywhere" }}
        >
          {word}
        </Marker>
      </Highlight>
      {compact ? null : (
        <div style={{ marginBottom: "auto", fontSize: 19, lineHeight: 1.4 }}>
          {desc}
        </div>
      )}
    </div>
  );
}

/** The card's back: identical for crew and the imposter, so a peek never leaks a role. */
function WordCardBack() {
  const { t } = useLocale();
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 14,
      }}
    >
      <Icon name="cards" size={56} color="var(--opg-ink-secondary)" />
      <Marker size={26}>{t.imposter.wordPanel.holdToPeek}</Marker>
    </div>
  );
}

/** The stage region above the card: deliberately empty during word-check (§4), the clue-order
 * strip during clues. Never both a secret and a look-at-me stage at once. */
function WordCardStage({
  phase,
  stage,
  players,
}: {
  phase: ImposterPhase;
  stage: ImposterHostView | null;
  players: PlayerSummary[];
}) {
  if (stage === null) return null;
  if (phase === "word-check") return <StageWordCheck />;
  return <StageClues view={stage} players={players} />;
}

function WordCard(props: SectionProps) {
  const { t } = useLocale();
  const { view, players, me, deadline, clock, stage } = props;
  const [revealed, setRevealed] = useState(false);
  const [everRevealed, setEverRevealed] = useState(false);
  const buzz = useBuzz();
  const wrapRef = useRef<HTMLDivElement>(null);

  const reveal = () => {
    setRevealed(true);
    setEverRevealed(true);
    buzz("flip", wrapRef.current);
  };
  const toggle = () => {
    if (revealed) {
      setRevealed(false);
      return;
    }
    reveal();
  };

  return (
    <>
      <Strip
        progress={cluesProgress(t, view, stage)}
        right={
          <WordCardTimerSlot view={view} deadline={deadline} clock={clock} />
        }
      />
      <WordCardStage phase={view.phase} stage={stage} players={players} />
      <ClueBanner view={view} players={players} me={me} />
      <div
        ref={wrapRef}
        style={{ flex: "1 1 auto", minHeight: "min-content", display: "flex", marginTop: 8 }}
      >
        <FlipCard
          label={t.imposter.wordPanel.secretCard}
          flipped={revealed}
          onFlip={reveal}
          back={<WordCardBack />}
          front={<WordPanel view={view} />}
          style={{ flexGrow: 1 }}
        />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flexGrow: 1 }}>
          <MeRow me={me} />
        </div>
        {everRevealed ? (
          <HideButton hidden={!revealed} onToggle={toggle} />
        ) : null}
      </div>
    </>
  );
}

/** The speaker's own word, held in the centre of the screen and coverable on demand. */
/**
 * Basis 0, not `auto`: an `auto` basis sizes a column from its content, so the word card
 * never shrinks and pushes "I'm done" off the bottom of the phone. The card is the part
 * with slack — the button is not.
 */
const FILL_COLUMN: CSSProperties = {
  // Basis auto, not 0: the card takes the space it is given and gives space back when the
  // screen is tight, but it starts from the height its own content needs. With a basis of 0 it
  // is squeezed to whatever is left over — at 200% text that was 34px, and the "Hide word"
  // button inside it then painted straight over "I'm done" on the row below.
  flex: "1 1 auto",
  // Shrinks, but never below what it needs to draw itself. A plain 0 lets this column be
  // squeezed to a sliver while the card and button inside keep their size and paint over the
  // row below — which is what "Hide word" did to "I'm done" at 200% text.
  minHeight: "min-content",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

function WordPeek({
  view,
  hidden,
  onToggle,
}: {
  view: ImposterPlayerView;
  hidden: boolean;
  onToggle: () => void;
}) {
  const { t } = useLocale();
  return (
    <div style={FILL_COLUMN}>
      <Card
        variant="M"
        style={{
          ...FILL_COLUMN,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          padding: "20px 18px",
          // The card holds its own content. Without this, a panel too tall for the card is
          // drawn over the controls below it, where it swallows their taps.
          overflow: "hidden",
        }}
      >
        {hidden ? null : <WordPanel view={view} compact />}
        {hidden ? (
          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: "var(--opg-ink-secondary)",
              textAlign: "center",
            }}
          >
            {t.imposter.wordPanel.covered}
          </div>
        ) : null}
      </Card>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <HideButton hidden={hidden} onToggle={onToggle} />
      </div>
    </div>
  );
}

/** Runs `effect` exactly once, right after mount, always reading its latest closure. */
function useOnceOnMount(effect: () => void): void {
  const effectRef = useRef(effect);
  useEffect(() => {
    effectRef.current = effect;
  });
  useEffect(() => {
    effectRef.current();
    // Deliberately empty: this is a mount-only effect; the latest effect body
    // is read through the ref above so it never goes stale.
  }, []);
}

function YourTurn(props: SectionProps) {
  const { t } = useLocale();
  const { view, me, clock, send, players, stage } = props;
  const [hidden, setHidden] = useState(false);
  const toggle = () => setHidden((value) => !value);
  const next = nameOf(players, view.nextSpeakerId, t.common.someone);
  const passNote = view.nextSpeakerId
    ? format(t.imposter.clues.passesTo, { name: next })
    : t.imposter.clues.lastClueForWord;
  const buzz = useBuzz();
  const noteRef = useRef<HTMLDivElement>(null);

  useOnceOnMount(() => {
    // Keyed on the turn's own timestamp, not the phase deadline: the clue phase has no
    // deadline any more, so timerStartedAt stops changing after the first speaker and
    // every later turn would arrive silently.
    if (clock.now() - view.turnStartedAt < 1500) {
      buzz("turn", noteRef.current);
    }
  });

  return (
    <>
      <Strip progress={cluesProgress(t, view, stage)} right={<MeTag me={me} />} />
      {stage === null ? null : <StageClues view={stage} players={players} />}
      <div ref={noteRef}>
        <StickyNote
          tilt={-1.5}
          style={{
            margin: "6px 4px 0",
            padding: "14px 22px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div>
            <Marker size={34} level={1}>{t.imposter.clues.yourTurnBang}</Marker>
            <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.3 }}>
              {t.imposter.clues.sayClueShort}
            </div>
          </div>
          <YourTurnBadge view={view} />
        </StickyNote>
      </div>
      {/* Your own word stays the middle of the screen while you speak: it is the thing
          you are looking at, and it has to be coverable with a thumb when someone leans in. */}
      <WordPeek view={view} hidden={hidden} onToggle={toggle} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Button size="xl" fullWidth onClick={() => send({ type: "done" })}>
          <Icon name="check" size={24} color="var(--opg-paper)" />
          <span>{t.imposter.clues.imDone}</span>
        </Button>
        <div
          style={{
            fontSize: 17,
            color: "var(--opg-ink-secondary)",
            textAlign: "center",
          }}
        >
          {passNote}
        </div>
      </div>
    </>
  );
}

/** The VIP's button to end the talk; for everyone else, whose phone it is on. */
function DiscussFooter({ me, players, send }: SectionProps) {
  const { t } = useLocale();
  if (me?.isVip === true) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Button size="xl" fullWidth onClick={() => send({ type: "open-vote" })}>
          {t.imposter.discuss.openVote}
        </Button>
        <div style={{ fontSize: 17, color: "var(--opg-ink-secondary)", textAlign: "center" }}>
          {t.imposter.discuss.openVoteNote}
        </div>
      </div>
    );
  }
  const vip = players.find((player) => player.isVip)?.name ?? t.common.someone;
  return (
    <div style={{ fontSize: 17, fontWeight: 700, textAlign: "center" }}>
      {format(t.imposter.discuss.vipOpens, { name: vip })}
    </div>
  );
}

/** Table talk: the word starts covered, since people lean in to argue, and one tap checks it. */
function DiscussView(props: SectionProps) {
  const { t } = useLocale();
  const { view, players, deadline, clock, stage } = props;
  const [hidden, setHidden] = useState(true);
  return (
    <>
      <Strip
        progress={progressFor(t, view)}
        right={<Timer deadline={deadline} clock={clock} />}
      />
      {stage === null ? null : <StageDiscuss view={stage} players={players} />}
      <StickyNote tilt={-1.5} style={{ margin: "6px 4px 0", padding: "14px 22px" }}>
        <Marker size={34} level={1}>{t.imposter.discuss.heading}</Marker>
        <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.3 }}>
          {t.imposter.discuss.question}
        </div>
      </StickyNote>
      <WordPeek view={view} hidden={hidden} onToggle={() => setHidden((value) => !value)} />
      <DiscussFooter {...props} />
    </>
  );
}

function voteRowStyle(index: number, selected: boolean): CSSProperties {
  return {
    minHeight: 66,
    paddingBlock: 8,
    paddingInlineStart: 12,
    paddingInlineEnd: selected ? 14 : 16,
    display: "flex",
    alignItems: "center",
    gap: 14,
    width: "100%",
    textAlign: "start",
    color: "var(--opg-ink)",
    background: selected ? "var(--opg-highlight-soft)" : "var(--opg-card)",
    border: selected
      ? "5px solid var(--opg-marker)"
      : "4px solid var(--opg-ink)",
    borderRadius:
      index % 2 === 0 ? "var(--opg-radius-m)" : "var(--opg-radius-m-alt)",
    transform: selected ? "rotate(-1deg)" : undefined,
  };
}

function VotePickMark({ selected }: { selected: boolean }) {
  const { t } = useLocale();
  if (!selected)
    return <Icon name="pencil" size={30} color="var(--opg-muted)" />;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <Icon name="check" size={28} color="var(--opg-marker)" />
      <div style={{ fontSize: 17, fontWeight: 700 }}>{t.imposter.vote.yourPick}</div>
    </div>
  );
}

function VoteRow({
  id,
  index,
  selected,
  players,
  onPick,
}: {
  id: PlayerId;
  index: number;
  selected: boolean;
  players: PlayerSummary[];
  onPick: () => void;
}) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      onClick={onPick}
      style={voteRowStyle(index, selected)}
    >
      <Avatar
        id={avatarOf(players, id)}
        size={48}
        alt={format(t.imposter.avatarAlt, { name: nameOf(players, id, t.common.someone) })}
      />
      <div style={{ flexGrow: 1, minWidth: 0, fontSize: 21, fontWeight: 700 }}>
        {nameOf(players, id, t.common.someone)}
      </div>
      <VotePickMark selected={selected} />
    </button>
  );
}

/** Buzzes "locked" the moment `myVote` flips from null to set while mounted; a remount
 * that arrives already locked (a reconnect) never buzzes. */
function useVoteLockBuzz(
  myVote: PlayerId | null,
  ref: RefObject<HTMLDivElement | null>,
): void {
  const buzz = useBuzz();
  const buzzRef = useRef(buzz);
  useEffect(() => {
    buzzRef.current = buzz;
  });
  const mountedRef = useRef(false);
  const prevRef = useRef(myVote);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevRef.current = myVote;
      return;
    }
    const justLocked = prevRef.current === null && myVote !== null;
    prevRef.current = myVote;
    if (justLocked) buzzRef.current("locked", ref.current);
  }, [myVote, ref]);
}

function VoteLocked(
  props: SectionProps & { pulseRef?: RefObject<HTMLDivElement | null> },
) {
  const { t } = useLocale();
  const { view, players, deadline, clock, pulseRef, stage } = props;
  const votedFor = findPlayer(players, view.myVote);
  return (
    <>
      <Strip
        progress={progressFor(t, view)}
        right={<Timer deadline={deadline} clock={clock} />}
      />
      {stage === null ? null : <StageVote view={stage} players={players} />}
      <div ref={pulseRef}>
        <Card
          variant="M"
          tilt={1}
          style={{
            padding: "24px 20px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            textAlign: "center",
          }}
        >
          <Icon name="check" size={40} color="var(--opg-marker)" />
          <Marker size={32} level={1}>{t.imposter.vote.lockedIn}</Marker>
          <div style={{ fontSize: 18, fontWeight: 700 }}>
            {votedFor
              ? format(t.imposter.vote.youVotedFor, { name: votedFor.name })
              : t.imposter.vote.youVoted}
          </div>
          <div style={{ fontSize: 17, color: "var(--opg-ink-secondary)" }}>
            {t.imposter.vote.waitingOthers}
          </div>
          <div style={{ fontSize: 17, color: "var(--opg-ink-secondary)" }}>
            {format(t.imposter.vote.votedSoFar, { count: view.votedCount })}
          </div>
        </Card>
      </div>
    </>
  );
}

function VoteView(props: SectionProps) {
  const { view } = props;
  const lockRef = useRef<HTMLDivElement>(null);
  useVoteLockBuzz(view.myVote, lockRef);
  if (view.myVote !== null) return <VoteLocked {...props} pulseRef={lockRef} />;
  const formKey = `${view.wordNumber}:${view.voteCandidates.join(",")}`;
  return <VoteForm key={formKey} {...props} />;
}

/**
 * The picking form. It unmounts while a vote is locked and is keyed by word and roster,
 * so a kick that clears `myVote`, a vote the server dropped because its target left,
 * or a new word always starts from a clean pick/sent state.
 */
function VoteForm(props: SectionProps) {
  const { t } = useLocale();
  const { view, players, deadline, clock, send, stage } = props;
  const [pick, setPick] = useState<PlayerId | null>(null);
  const [sent, setSent] = useState(false);
  return (
    <>
      <Strip
        progress={progressFor(t, view)}
        right={<Timer deadline={deadline} clock={clock} />}
      />
      {stage === null ? null : <StageVote view={stage} players={players} />}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <Marker size={32} level={1} style={{ lineHeight: 1.15 }}>
          {t.imposter.vote.whoIsImposter}
        </Marker>
        <div style={{ fontSize: 19, lineHeight: 1.35 }}>
          {t.imposter.vote.pickOne}
        </div>
      </div>
      <div
        style={{
          flexGrow: 1,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {view.voteCandidates.map((id, index) => (
          <VoteRow
            key={id}
            id={id}
            index={index}
            selected={pick === id}
            players={players}
            onPick={() => setPick(id)}
          />
        ))}
      </div>
      <Button
        size="lg"
        fullWidth
        disabled={pick === null || sent}
        disabledReason={pick === null ? t.imposter.vote.pickSomeoneFirst : undefined}
        onClick={() => {
          if (pick === null || sent) return;
          setSent(true);
          send({ type: "vote", target: pick });
        }}
      >
        <Icon name="lock" size={22} color="var(--opg-paper)" />
        <span>{t.imposter.vote.lockInVote}</span>
      </Button>
    </>
  );
}

function cluesPhase(props: SectionProps): ReactNode {
  return props.view.isMyTurn ? (
    <YourTurn {...props} />
  ) : (
    <WordCard {...props} />
  );
}

function lastChancePhase(props: SectionProps): ReactNode {
  return props.view.isMyLastChance ? (
    <GuessView {...props} />
  ) : (
    <GuessWaiting {...props} />
  );
}

function ResultPhase(props: SectionProps): ReactNode {
  const { t } = useLocale();
  return <PhoneResult {...props} progress={progressFor(t, props.view)} />;
}

type PhaseComponent = (props: SectionProps) => ReactNode;

const PHONE_PHASES = {
  "word-check": WordCard,
  clues: cluesPhase,
  discuss: DiscussView,
  vote: VoteView,
  reveal: PhoneReveal,
  "last-chance": lastChancePhase,
  result: ResultPhase,
} satisfies Record<ImposterPhase, PhaseComponent>;

function renderPhase(props: SectionProps): ReactNode {
  const Phase = PHONE_PHASES[props.view.phase];
  return <Phase {...props} />;
}

/** Phases clamped to the screen, so the action under the word card never needs a scroll. */
const FITTED_PHASES: ReadonlySet<ImposterPhase> = new Set(["clues", "discuss"]);

export interface PhoneProps {
  view: ImposterPlayerView;
  room: PlayerRoomView;
  deadline: number | null;
  timerStartedAt: number | null;
  clock: ServerClock;
  send: (action: ImposterAction) => void;
  /** The host view, in a no-TV room only; null in a room with a shared screen. */
  stage: ImposterHostView | null;
}

export function Phone({
  view,
  room,
  deadline,
  timerStartedAt,
  clock,
  send,
  stage,
}: PhoneProps) {
  return (
    <PhoneScreen
      fit={FITTED_PHASES.has(view.phase)}
      roomCode={phoneRoomCode(room)}
      finalRoundsLeft={doubledRoundsLeft(view.pointsMultiplier, { number: view.wordNumber, count: view.wordCount })}
    >
      <PhaseEnter phaseKey={`${view.wordNumber}:${view.phase}`}>
        {renderPhase({
          view,
          players: room.players,
          me: findPlayer(room.players, room.you),
          deadline,
          timerStartedAt,
          clock,
          send,
          stage,
        })}
      </PhaseEnter>
    </PhoneScreen>
  );
}
