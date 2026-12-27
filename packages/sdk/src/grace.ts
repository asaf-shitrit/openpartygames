import type { PlayerId } from "@opg/protocol";

/**
 * How long a phase waits for a player who dropped out after everyone still connected has
 * acted. Short enough that a vote does not wait out a 30-45s timer for someone who left,
 * long enough that a phone locking for a second still gets its vote in on reconnect.
 *
 * A server restart does not trigger this: the Worker's restore grace keeps every seat
 * "connected" for 20s after a restore, so nobody looks missing until that has passed.
 */
export const LEFT_PLAYER_GRACE_MS = 8_000;

/**
 * What a grace pull-in remembers so a returning player can get the original deadline back:
 * `from` is the deadline the pull-in set, `to` the one it replaced (null when the phase had
 * none). It only counts while the state's deadline is still `from`, so a later phase that
 * carries the field along by accident never restores a stale deadline.
 */
export interface GraceRestore {
  from: number;
  to: number | null;
}

interface GraceState {
  deadline: number | null;
  graceRestore?: GraceRestore | undefined;
}

/**
 * Pulls a phase's deadline in to `min(current deadline, now + LEFT_PLAYER_GRACE_MS)`.
 * Call it when everyone connected has acted and only disconnected players are missing.
 * Returns the same state object when the deadline is already that close, so the room
 * does not treat a repeat call as a change. A real pull-in records the replaced deadline
 * in `graceRestore` for {@link restoreDeadline}.
 */
export function pullInDeadline<S extends GraceState>(state: S, now: number): S {
  const limit = now + LEFT_PLAYER_GRACE_MS;
  if (state.deadline !== null && state.deadline <= limit) return state;
  return {
    ...state,
    deadline: limit,
    graceRestore: { from: limit, to: state.deadline },
  };
}

/**
 * Undoes a {@link pullInDeadline} when a player who had not acted is connected again: the
 * deadline goes back to the original one. The original is never later than it was, so the
 * returning player gets at most what was left of the phase. If the original has already
 * passed, the grace deadline stays so the player still gets the rest of the grace. Once the
 * grace itself has run out the phase is over, even if the alarm that closes it is still on its
 * way, so a return that late restores nothing. Returns the same state object when there is
 * nothing to restore.
 */
export function restoreDeadline<S extends GraceState>(state: S, now: number): S {
  const mark = state.graceRestore;
  if (mark === undefined || state.deadline !== mark.from) return state;
  if (mark.from <= now) return state;
  if (mark.to !== null && mark.to <= now) return state;
  return { ...state, deadline: mark.to, graceRestore: undefined };
}

/** What a phase is waiting for: the players who have something to do, and whether each has. */
export interface PhaseWait {
  playerIds: readonly PlayerId[];
  /** True once the player has acted, and for a player with nothing they could do. */
  isDone: (playerId: PlayerId) => boolean;
}

/** The part of a game's context the grace clock reads. */
interface GraceContext {
  now: number;
  connectedIds: readonly PlayerId[];
}

/** Nobody is left to wait for, connected or not: the phase can end now. */
export function everyoneDone({ playerIds, isDone }: PhaseWait): boolean {
  return playerIds.length > 0 && playerIds.every(isDone);
}

/**
 * Everyone connected is done, so only players who are away can be holding the phase up. False
 * when nobody is connected at all.
 */
export function onlyAbsentLeft({ playerIds, isDone }: PhaseWait, connectedIds: readonly PlayerId[]): boolean {
  const connected = playerIds.filter((id) => connectedIds.includes(id));
  return connected.length > 0 && connected.every(isDone);
}

/**
 * The phase's grace clock: pulled in while only absent players are missing (a locked phone keeps
 * its turn for LEFT_PLAYER_GRACE_MS), and given back once someone who is not done is connected
 * again. Call it after an action that did not end the phase, and from `onPlayersChanged`.
 */
export function graceDeadline<S extends GraceState>(state: S, wait: PhaseWait, ctx: GraceContext): S {
  return onlyAbsentLeft(wait, ctx.connectedIds) ? pullInDeadline(state, ctx.now) : restoreDeadline(state, ctx.now);
}
