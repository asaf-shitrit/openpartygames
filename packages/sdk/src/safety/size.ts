// How big a room gets when everyone sends as much as the rules accept.
import { MAX_MESSAGE_LENGTH } from "@opg/protocol";
import { GAP_MS_CAP, GRID, MAX_INK_INDEX, MAX_POINTS_PER_DOODLE, MAX_STROKES_PER_DOODLE, STROKE_MS_CAP, type Stroke } from "../doodle";
import type { Rng } from "../types";
import { sampleContent } from "./content";
import type { AnyGameSafety, SafeView } from "./contract";
import { found } from "./diff";
import { playOut, type Rehearsal } from "./rehearsal";
import { Table } from "./table";

/**
 * A room is saved under one storage key, and Cloudflare caps a key and its value at 2 MB together
 * (plan/0003-doodle-bluff.md, "Durable Object snapshot arithmetic").
 */
export const MAX_SAVED_ROOM_BYTES = 2_000_000;
/**
 * The most one screen may be sent at once. Every change sends every screen its whole view, so this
 * is a budget, not a platform limit: about twice the most we send today, a finished Sketch Phone
 * chain with every drawing at its caps (some 136 KB).
 */
export const MAX_VIEW_BYTES = 256 * 1024;
/** Items in the enabled packs, all of which a saved room carries: ten times our largest kind today. */
const LARGEST_CATALOGUE = 1000;

/** The length of a text in UTF-8, counted here because the SDK has no TextEncoder to call. */
function bytes(text: string): number {
  let total = text.length;
  for (const [wide] of text.matchAll(/[\u0080-\uffff]/g)) total += wide < "\u0800" ? 1 : 2;
  return total;
}

const FULL_STROKE_POINTS = Math.floor(MAX_POINTS_PER_DOODLE / MAX_STROKES_PER_DOODLE);
/** As many full strokes as fit in one frame from a phone. */
const STROKES_PER_CHUNK = 16;

/** A stroke that is as long to write down as it can be: corner to corner and back, timings at their caps. */
function fullStroke(): Stroke {
  const far = GRID - 1;
  const p = Array.from({ length: FULL_STROKE_POINTS }, (_, i) => (i % 2 === 0 ? [-far, -far] : [far, far])).flat();
  return { c: MAX_INK_INDEX, d: STROKE_MS_CAP, g: GAP_MS_CAP, p: [0, 0, ...p.slice(2)] };
}

/** The next chunk of the largest drawing a pad can send, or null once it holds `drawn` = every stroke. */
export function fullestStrokes(drawn: number): Stroke[] | null {
  const left = MAX_STROKES_PER_DOODLE - drawn;
  return left <= 0 ? null : Array.from({ length: Math.min(left, STROKES_PER_CHUNK) }, fullStroke);
}

export interface Sizes {
  /** The largest message any screen was sent. */
  view: number;
  /** The phase it was sent in. */
  viewPhase: string;
  /** The largest frame a phone sent, in characters, as the parser counts them. */
  phoneFrame: number;
  savedRoom: number;
  finished: boolean;
}

/** The game with its own heavy bot in place of the everyday one, when it has one. */
function withHeavyBot(safety: AnyGameSafety): AnyGameSafety {
  if (safety.heaviest === undefined) return safety;
  // Nothing rare: an undo would only make the drawings lighter.
  return { ...safety, rarely: undefined, game: { ...safety.game, bot: (view: SafeView, rng: Rng) => safety.heaviest?.(view, rng) ?? null } };
}

/** The largest message the room would send any one screen now. */
function largestView(table: Table): number {
  return Math.max(...table.frames().map(({ json }) => bytes(`{"t":"state","view":${json}}`)));
}

/** Plays a game at its largest and keeps the high-water marks. */
export function measure({ setting }: Pick<Rehearsal, "setting">): Sizes {
  const content = sampleContent(setting.safety.game.contentKind, LARGEST_CATALOGUE);
  const table = Table.open({ ...setting, safety: withHeavyBot(setting.safety), content, seed: 1 });
  const sizes: Sizes = { view: 0, viewPhase: "", phoneFrame: 0, savedRoom: 0, finished: false };
  let phase = "";
  const weigh = (): void => {
    const now = table.phase();
    const view = largestView(table);
    if (now !== null && view > sizes.view) Object.assign(sizes, { view, viewPhase: now });
    // The state only grows inside a phase, so the end of each is where it is largest.
    if (now !== phase) sizes.savedRoom = Math.max(sizes.savedRoom, bytes(table.save().data));
    phase = now ?? "";
  };
  weigh();
  sizes.finished = playOut(table, (move) => {
    if (move !== "wait") sizes.phoneFrame = Math.max(sizes.phoneFrame, JSON.stringify({ t: "game-action", action: move.action }).length);
    weigh();
  });
  return sizes;
}

/** What is sent and what is saved stay inside their limits in the heaviest game the rules allow. */
export function checkSize(rehearsal: Pick<Rehearsal, "setting">): string[] {
  const sizes = measure(rehearsal);
  return found([
    [sizes.view > MAX_VIEW_BYTES, `a screen is sent ${sizes.view} bytes in "${sizes.viewPhase}", over ${MAX_VIEW_BYTES}`],
    [sizes.savedRoom > MAX_SAVED_ROOM_BYTES, `the saved room takes ${sizes.savedRoom} bytes, over ${MAX_SAVED_ROOM_BYTES}`],
    [sizes.phoneFrame > MAX_MESSAGE_LENGTH, `a phone sends ${sizes.phoneFrame} characters, over ${MAX_MESSAGE_LENGTH}`],
    [!sizes.finished, "the heaviest game never finishes, so its largest moment was never measured"],
  ]);
}
