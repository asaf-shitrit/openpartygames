// The phone role card: face down until held (or tapped) to reveal the secret side.
// Animates `rotate` on an inner wrapper only, so it never clobbers a parent's transform.
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../reduced-motion";
import { PRESSABLE_CLASS } from "../primitives";

const DEFAULT_HOLD_MS = 400;
const FLIP_DURATION_MS = 420;
const CROSSFADE_DURATION_MS = 220;
/**
 * The height a flipping card asks for — as much as it can have, not more than there is. A flat
 * 300px is a floor the card cannot go under even on a screen that has less than 300px left for
 * it, which is what happens at 200% text on a phone screen that clamps to its viewport: the
 * card keeps its floor and the controls under it are pushed off the bottom instead.
 */
const MIN_HEIGHT = "min(300px, 100%)";

export interface FlipCardProps {
  /** Content on the back (shown face down). */
  back: ReactNode;
  /** Secret content revealed when flipped. */
  front: ReactNode;
  /** Controlled flip state. */
  flipped: boolean;
  onFlip: () => void;
  /** Hold duration before a press flips it. Default 400ms. A quick tap also flips. */
  holdMs?: number;
  label: string;
  /** Classes for each face's paper, e.g. "opg-card-back" and "opg-lined". */
  backClassName?: string;
  frontClassName?: string;
  /** Tilts the whole card, whichever face is up. */
  tilt?: number;
  style?: CSSProperties;
}

const ROOT_STYLE: CSSProperties = {
  position: "relative",
  // A column, so the card's faces fill whatever height the parent gives it instead of stopping
  // at their floor.
  display: "flex",
  flexDirection: "column",
  minHeight: MIN_HEIGHT,
  width: "100%",
  padding: 0,
  border: "none",
  background: "transparent",
  // A button takes the browser's own font and ink unless told otherwise.
  font: "inherit",
  color: "inherit",
  cursor: "pointer",
  perspective: "1200px",
};

const FACE_STYLE: CSSProperties = {
  position: "relative",
  width: "100%",
  minHeight: MIN_HEIGHT,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  // A face holds its own content. The front face is absolutely positioned, so without this
  // anything too tall for the card is drawn over whatever follows it — on the Imposter clue
  // screen that was the word panel's description landing on top of "Hide word" and "I'm done",
  // where it swallowed the taps meant for them.
  overflow: "hidden",
  backgroundColor: "var(--opg-card)",
  border: "4px solid var(--opg-ink)",
  borderRadius: "var(--opg-radius-l)",
};

interface HoldToFlip {
  pressing: boolean;
  onPointerDown: () => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
}

function useHoldToFlip(
  flipped: boolean,
  holdMs: number,
  onFlip: () => void,
): HoldToFlip {
  const [pressing, setPressing] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const onPointerDown = () => {
    if (flipped) return;
    setPressing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setPressing(false);
      onFlip();
    }, holdMs);
  };

  const onPointerUp = () => {
    if (flipped) return;
    const heldToCompletion = timerRef.current === null;
    clearTimer();
    setPressing(false);
    if (!heldToCompletion) onFlip();
  };

  const onPointerCancel = () => {
    clearTimer();
    setPressing(false);
  };

  return { pressing, onPointerDown, onPointerUp, onPointerCancel };
}

function useFlipAnimation(flipped: boolean, reduced: boolean) {
  const innerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<Animation | null>(null);
  const [mountedFlipped] = useState(flipped);

  useEffect(() => {
    const el = innerRef.current;
    // Cancel the finished flip first: its `fill: both` keeps pinning the inner face at
    // 180deg, which hides both faces once `flipped` goes back to false.
    animationRef.current?.cancel();
    animationRef.current = null;
    if (el === null || !flipped || mountedFlipped) return;
    if (reduced) return;
    const animation = el.animate(
      [{ rotate: "y 0deg" }, { rotate: "y 180deg" }],
      {
        duration: FLIP_DURATION_MS,
        easing: "ease-in-out",
        fill: "both",
      },
    );
    // Cancelling an animation rejects its `finished` promise, and nothing waits on it.
    animation.finished.catch(() => undefined);
    animationRef.current = animation;
  }, [flipped, mountedFlipped, reduced]);

  return { innerRef, mountedFlipped };
}

/**
 * Both faces share one grid cell, so the card is as tall as the taller face. The front used to
 * be absolutely positioned over the back, which sized the card from the back alone: a front
 * with more to say than the back (the Imposter's briefing, the word and what to do with it)
 * was clipped by its own card whatever room the screen had.
 */
const STACK_STYLE: CSSProperties = {
  position: "relative",
  width: "100%",
  flexGrow: 1,
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gridTemplateRows: "minmax(min-content, 1fr)",
};

function innerStyle(flipped: boolean, reduced: boolean): CSSProperties {
  if (reduced) return STACK_STYLE;
  return {
    ...STACK_STYLE,
    transformStyle: "preserve-3d",
    rotate: flipped ? "y 180deg" : "y 0deg",
  };
}

function facePositionStyle(): CSSProperties {
  return { position: "relative", gridArea: "1 / 1" };
}

function flippedFaceStyle(backFace: boolean): CSSProperties {
  return {
    ...FACE_STYLE,
    ...facePositionStyle(),
    backfaceVisibility: "hidden",
    rotate: backFace ? undefined : "y 180deg",
  };
}

function crossfadeFaceStyle(visible: boolean): CSSProperties {
  return {
    ...FACE_STYLE,
    ...facePositionStyle(),
    opacity: visible ? 1 : 0,
    transition: `opacity ${CROSSFADE_DURATION_MS}ms ease-out`,
  };
}

function faceTransitionStyle(
  reduced: boolean,
  visible: boolean,
  backFace: boolean,
): CSSProperties {
  if (reduced) return crossfadeFaceStyle(visible);
  return flippedFaceStyle(backFace);
}

function handleKeyDown(
  event: KeyboardEvent<HTMLButtonElement>,
  flipped: boolean,
  onFlip: () => void,
): void {
  if (flipped) return;
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  onFlip();
}

export function FlipCard({
  back,
  front,
  flipped,
  onFlip,
  holdMs = DEFAULT_HOLD_MS,
  label,
  backClassName,
  frontClassName,
  tilt,
  style,
}: FlipCardProps) {
  const reduced = useReducedMotion();
  const hold = useHoldToFlip(flipped, holdMs, onFlip);
  const { innerRef } = useFlipAnimation(flipped, reduced);
  const showFront = flipped;

  return (
    <button
      type="button"
      className={PRESSABLE_CLASS}
      aria-pressed={flipped}
      aria-label={label}
      style={{
        ...ROOT_STYLE,
        transform: tilt === undefined ? undefined : `rotate(${tilt}deg)`,
        scale: hold.pressing ? "0.97" : "1",
        ...style,
      }}
      onPointerDown={hold.onPointerDown}
      onPointerUp={hold.onPointerUp}
      onPointerCancel={hold.onPointerCancel}
      onKeyDown={(event) => handleKeyDown(event, flipped, onFlip)}
    >
      <div ref={innerRef} style={innerStyle(flipped, reduced)}>
        <div className={backClassName} style={faceTransitionStyle(reduced, !showFront, true)}>
          {back}
        </div>
        <div
          className={frontClassName}
          style={faceTransitionStyle(reduced, showFront, false)}
          aria-hidden={!showFront}
          aria-live="polite"
        >
          {showFront ? front : null}
        </div>
      </div>
    </button>
  );
}
