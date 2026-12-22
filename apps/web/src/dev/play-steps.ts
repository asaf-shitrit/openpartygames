// Plays a preview's steps on the screen /dev/screens has mounted: the presses and typing that
// lead to a state only the component holds. A step that finds nothing throws, so a preview whose
// screen changed under it fails instead of quietly showing the state before the step.
import type { PreviewStep } from "@opg/ui";

const TEXT_FIELD = "input, textarea";

function targetOf(selector: string, text: string): HTMLElement {
  const matches = [...document.querySelectorAll<HTMLElement>(selector)];
  const target = matches.find((el) => (el.textContent ?? "").includes(text));
  if (target === undefined) {
    throw new Error(`Preview step found no "${selector}" containing "${text}"`);
  }
  return target;
}

/** A whole tap: controls listen for a click or for the pointer going down and up. */
function press(target: HTMLElement): void {
  target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  target.click();
}

/**
 * Sets the value through the element's own prototype. React puts its own setter on the element
 * and ignores an input event whose value it has already seen, so a plain assignment is dropped.
 */
function typeInto(target: HTMLElement, value: string): void {
  Reflect.set(Object.getPrototypeOf(target), "value", value, target);
  target.dispatchEvent(new Event("input", { bubbles: true }));
}

function play(step: PreviewStep): void {
  if ("press" in step) press(targetOf(step.press, step.text ?? ""));
  else typeInto(targetOf(step.into ?? TEXT_FIELD, ""), step.type);
}

/** Resolves once React has rendered what the last step changed and the browser has painted it. */
function painted(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function ends(animation: Animation): boolean {
  return animation.effect?.getComputedTiming().endTime !== Infinity;
}

/**
 * Resolves once whatever a step set moving has come to rest: a card halfway through turning over
 * is edge-on, with nothing of it to see or tap. Animations that loop for ever are left alone.
 */
async function still(): Promise<void> {
  const moving = document.documentElement.getAnimations({ subtree: true }).filter(ends);
  await Promise.allSettled(moving.map((animation) => animation.finished));
}

/**
 * Plays the steps in order, letting the screen render between them: a later step may need what an
 * earlier one brought up. Stops if `cancelled`.
 */
export async function playSteps(
  steps: readonly PreviewStep[],
  cancelled: () => boolean = () => false,
): Promise<void> {
  const [next, ...rest] = steps;
  if (next === undefined || cancelled()) return;
  play(next);
  await painted();
  await still();
  await playSteps(rest, cancelled);
}
