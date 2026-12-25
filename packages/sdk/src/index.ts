export type * from "./types";
// Implemented in rng.ts and room.ts:
//   createRng(seed: number): Rng & { state(): number }   (restoreRng(state) continues a sequence)
//   createRoom(options: CreateRoomOptions): RoomCore
//   restoreRoom(snapshot: RoomSnapshot, games: AnyGame[], newToken: () => string): RoomCore
//   normalizeAnswer(text: string): string   (lowercase, trim, strip punctuation and leading a/an/the, collapse spaces)
//   answersMatch(a: string, b: string): boolean   (normalized equality, plus Hebrew's attached article ה on either side)
export { contentItemId, dedupeContent, mergeContent } from "./content";
export { createRng, restoreRng } from "./rng";
export { createRoom, restoreRoom, START_TIMEOUT_MS, VIP_GRACE_MS } from "./room";
export {
  everyoneDone,
  graceDeadline,
  LEFT_PLAYER_GRACE_MS,
  onlyAbsentLeft,
  pullInDeadline,
  restoreDeadline,
} from "./grace";
export type { GraceRestore, PhaseWait } from "./grace";
export { topAward } from "./awards";
export { addPoints, survivingVotes, withoutKey } from "./player-records";
export { doubledRoundsLeft, FINAL_ROUND_MULTIPLIER, roundMultiplier } from "./final-round";
export type { RoundPosition } from "./final-round";
export { inputMs, isQuick, RELAXED_INPUT_FACTOR, RELAXED_REVEAL_EXTRA_MS, revealMs } from "./room-options";
export { answersMatch, normalizeAnswer } from "./text";
export {
  chainHeldBy,
  chainLength,
  holderSeat,
  stepKind,
  transferRounds,
  wordsEndingChainLength,
} from "./chain";
export type { ChainStepKind } from "./chain";
export {
  doodleSchema,
  emptyDoodle,
  GAP_MS_CAP,
  GRID,
  MAX_INK_INDEX,
  MAX_POINTS_PER_DOODLE,
  MAX_POINTS_PER_STROKE,
  MAX_STROKES_PER_DOODLE,
  STROKE_MS_CAP,
  strokeSchema,
  TICK_MS,
} from "./doodle";
export type { Doodle, GridPoint, InkIndex, Stroke } from "./doodle";
export { chunkFits, editDoodle, MAX_POINTS_PER_CHUNK, totalPoints } from "./doodle-edit";
export type { DoodleEdit } from "./doodle-edit";
