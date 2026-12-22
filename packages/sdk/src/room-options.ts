// What a room's length and pace mean to a game. The options reach a game on `ctx.options`.
import type { RoomOptions } from "@opg/protocol";

/** How much longer players get to write, draw, describe, guess and vote at a relaxed pace. */
export const RELAXED_INPUT_FACTOR = 1.5;

/** How much longer a relaxed reveal stays up after its last beat, so nobody is cut off mid-laugh. */
export const RELAXED_REVEAL_EXTRA_MS = 6_000;

interface HasOptions {
  options?: RoomOptions;
}

function isRelaxed(ctx: HasOptions): boolean {
  return ctx.options?.pace === "relaxed";
}

export function isQuick(options: RoomOptions | undefined): boolean {
  return options?.length === "quick";
}

/** The timer of a phase that waits for players to do something. Not for beats or backstops. */
export function inputMs(ms: number, ctx: HasOptions): number {
  return isRelaxed(ctx) ? ms * RELAXED_INPUT_FACTOR : ms;
}

/** The length of a fixed reveal. Its beats stay where they are; only the end moves. */
export function revealMs(ms: number, ctx: HasOptions): number {
  return isRelaxed(ctx) ? ms + RELAXED_REVEAL_EXTRA_MS : ms;
}
