// Reactions on screen: the phone's four buttons, and the stamps they leave on a stage.
//
// A stamp never lands on words. On the TV it lives in the gap TvHeader already has between the
// game's name and the chips, in a slot that gives way when the gap is short. On a phone that
// draws its own stage it lands in the corner of the matching button of the bar, clear of the word.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { REACTION_COOLDOWN_MS, REACTIONS } from "@opg/protocol";
import type { AvatarId, ReactionId } from "@opg/protocol";
import { useLocale } from "@opg/i18n";
import { Avatar } from "./Avatar";
import { useBuzz } from "./haptics";
import { usePinnedBarScrollPadding } from "./pinned-bar";
import { PRESSABLE_CLASS } from "./primitives";
import { ReactionIcon } from "./ReactionIcon";

/** Stamps on a stage at once; a fifth takes the oldest one's place. */
export const REACTION_SLOTS = 4;

/**
 * How much longer than the server's cooldown the buttons wait. Two taps sent exactly one
 * cooldown apart can land closer together than that, and the second would vanish in silence.
 */
const COOLDOWN_SLACK_MS = 250;

/** One reaction on the stage. */
export interface ReactionStamp {
  key: number;
  /** 0 to REACTION_SLOTS - 1. A stamp keeps its place while others come and go. */
  slot: number;
  reaction: ReactionId;
  avatar: AvatarId | null;
}

const StampsContext = createContext<readonly ReactionStamp[]>([]);
/** Puts stamps on whatever stage renders inside: `TvHeader` on a TV, `ReactionBar` on a phone. */
export const ReactionStampsProvider = StampsContext.Provider;

const TV_STAMP_PX = 92;
const TV_GAP_PX = 14;

const TV_STAMP: CSSProperties = {
  position: "relative",
  width: TV_STAMP_PX,
  height: TV_STAMP_PX,
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

function TvStamp({ stamp }: { stamp: ReactionStamp | undefined }) {
  if (stamp === undefined) return <div style={TV_STAMP} />;
  return (
    <div style={TV_STAMP}>
      {/* Keyed by the stamp, so a new one in the same slot pops in again. */}
      <div
        key={stamp.key}
        className="opg-fx-sticker"
        data-testid="reaction-stamp"
        style={{ position: "relative", display: "flex", transform: `rotate(${stamp.slot % 2 === 0 ? -6 : 5}deg)` }}
      >
        <ReactionIcon reaction={stamp.reaction} size={72} />
        <Avatar id={stamp.avatar} size={36} style={{ position: "absolute", insetInlineEnd: -8, bottom: -6 }} />
      </div>
    </div>
  );
}

const SLOTS = Array.from({ length: REACTION_SLOTS }, (_, slot) => slot);

/**
 * The TV header's middle: takes only the width the title and the chips leave, and the height
 * the header already has. A slot that does not fit wraps onto a second line, which is clipped,
 * so a stamp is whole or absent. Hidden from screen readers: it is applause, several times a
 * second, and naming each clap would talk over the reveal.
 */
export function HeaderStamps() {
  const stamps = useContext(StampsContext);
  if (stamps.length === 0) return null;
  return (
    <div aria-hidden="true" style={{ position: "relative", flex: "1 1 0", minWidth: 0, alignSelf: "stretch" }}>
      <div
        style={{
          position: "absolute",
          insetInline: 24,
          top: "50%",
          height: TV_STAMP_PX,
          translate: "0 -50%",
          display: "flex",
          flexWrap: "wrap",
          alignContent: "flex-start",
          justifyContent: "center",
          columnGap: TV_GAP_PX,
          overflow: "hidden",
        }}
      >
        {SLOTS.map((slot) => (
          <TvStamp key={slot} stamp={stamps.find((each) => each.slot === slot)} />
        ))}
      </div>
    </div>
  );
}

/**
 * At 200% text four words no longer fit side by side, and a stack of buttons would take the
 * screen from the reveal. The words go first; every button keeps its name for a screen reader.
 */
const BAR_CSS = `
  .opg-reactions { container-type: inline-size; }
  @container (max-width: 260px) { .opg-reactions-word { display: none; } }
`;

const BAR: CSSProperties = {
  position: "sticky",
  bottom: 0,
  zIndex: 2,
  // Asked for, not inherited: the app lays screens out in a flex column, where auto side margins
  // shrink a box to its content, and this one's content has no width of its own to give.
  width: "100%",
  boxSizing: "border-box",
  maxWidth: 480,
  margin: "0 auto",
  padding: "8px 14px calc(8px + env(safe-area-inset-bottom, 0px))",
  background: "var(--opg-paper)",
  borderBlockStart: "3px solid var(--opg-ink)",
};

function buttonStyle(picked: boolean, cooling: boolean): CSSProperties {
  return {
    position: "relative",
    flex: "1 1 0",
    minWidth: 0,
    minHeight: 60,
    padding: "4px 2px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    color: "var(--opg-ink)",
    background: picked ? "var(--opg-highlight-soft)" : "var(--opg-card)",
    border: `3px ${cooling && !picked ? "dashed" : "solid"} var(--opg-ink)`,
    borderRadius: "var(--opg-radius-button)",
    opacity: cooling && !picked ? 0.6 : 1,
  };
}

/** Whose reaction just landed, in the button's top corner, clear of the word. */
function ButtonStamp({ stamp }: { stamp: ReactionStamp | undefined }) {
  if (stamp === undefined) return null;
  return (
    <span
      key={stamp.key}
      aria-hidden="true"
      className="opg-fx-sticker"
      data-testid="reaction-stamp"
      style={{ position: "absolute", top: 1, insetInlineEnd: 1, display: "flex" }}
    >
      <Avatar id={stamp.avatar} size={24} />
    </span>
  );
}

function ReactionButton({
  reaction,
  picked,
  cooling,
  stamp,
  onReact,
}: {
  reaction: ReactionId;
  picked: boolean;
  cooling: boolean;
  stamp: ReactionStamp | undefined;
  onReact: (el: HTMLElement) => void;
}) {
  const { t } = useLocale();
  const word = t.kit.reactions[reaction];
  return (
    <button
      type="button"
      className={`opg-reset ${PRESSABLE_CLASS}`}
      aria-label={word}
      // Not `disabled`: that would throw keyboard focus off the button on every tap.
      aria-disabled={cooling}
      onClick={(event) => {
        if (!cooling) onReact(event.currentTarget);
      }}
      style={buttonStyle(picked, cooling)}
    >
      <ReactionIcon reaction={reaction} size={30} />
      <span className="opg-reactions-word" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.1 }}>
        {word}
      </span>
      <ButtonStamp stamp={stamp} />
    </button>
  );
}

/** Tells every PhoneScreen how tall the bar is, so a screen that fits still fits above it. */
function useReservedHeight(bar: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = bar.current;
    if (el === null) return undefined;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--opg-reactions-h", `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--opg-reactions-h");
    };
  }, [bar]);
}

/** What was tapped last, for as long as the player has to wait before tapping again. */
function useCooldown(): [ReactionId | null, (reaction: ReactionId) => void] {
  const [picked, setPicked] = useState<ReactionId | null>(null);
  useEffect(() => {
    if (picked === null) return undefined;
    const id = window.setTimeout(() => setPicked(null), REACTION_COOLDOWN_MS + COOLDOWN_SLACK_MS);
    return () => window.clearTimeout(id);
  }, [picked]);
  return [picked, useCallback((reaction: ReactionId) => setPicked(reaction), [])];
}

export interface ReactionBarProps {
  onReact: (reaction: ReactionId) => void;
}

/**
 * The four reactions, pinned under a phone's reveal. Render it right after the PhoneScreen it
 * belongs to: the screen gives up the bar's height, so nothing sits underneath it.
 */
export function ReactionBar({ onReact }: ReactionBarProps) {
  const { t } = useLocale();
  // Oldest first, so the newest of each reaction is the one that stays.
  const newest = new Map(useContext(StampsContext).map((stamp) => [stamp.reaction, stamp]));
  const bar = useRef<HTMLElement>(null);
  const [picked, cool] = useCooldown();
  const buzz = useBuzz();
  useReservedHeight(bar);
  usePinnedBarScrollPadding(true, bar);
  return (
    <section ref={bar} className="opg-root" aria-label={t.kit.reactions.group} style={BAR}>
      <style>{BAR_CSS}</style>
      <div className="opg-reactions">
        <div style={{ display: "flex", gap: 8 }}>
          {REACTIONS.map((reaction) => (
            <ReactionButton
              key={reaction}
              reaction={reaction}
              picked={picked === reaction}
              cooling={picked !== null}
              stamp={newest.get(reaction)}
              onReact={(el) => {
                cool(reaction);
                buzz("flip", el);
                onReact(reaction);
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
