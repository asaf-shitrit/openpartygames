// What a phase does when there is nobody left to wait for: every phone gone, or the last player it
// waited on kicked. Both go wrong in one seat only, such as when the VIP is the artist, so these
// look at every visit to a phase and not just the first and the last.
import type { PlayerId } from "@opg/protocol";
import { waitOnlyFor } from "./drops";
import { everyVisit, type Moment, type Rehearsal } from "./rehearsal";
import { Table } from "./table";

function withSomethingToDo(table: Table): PlayerId[] {
  return table.roster.filter((playerId) => table.offer(playerId) !== null);
}

/**
 * Every phone drops at once, in join order and the other way round. A phase that waits on one
 * player is left out: it may well move on without them.
 */
function emptied(moment: Moment): string[] {
  if (withSomethingToDo(Table.load(moment.at)).length < 2) return [];
  const { roster } = moment.at;
  const backwards = roster.map((_, at) => roster[roster.length - 1 - at] ?? "");
  return [roster, backwards].flatMap((leaving) => {
    const table = Table.load(moment.at);
    const deadline = table.deadline();
    for (const playerId of leaving) table.drop(playerId);
    const left = table.deadline();
    if (left === deadline) return [];
    const [was, is] = [deadline, left].map((at) => (at === null ? "no deadline" : `${(at - table.clock) / 1000}s left`));
    return [`${moment.label}, every phone drops: the phase had ${was} and now has ${is}`];
  });
}

/** Plays on until everyone but `playerId` is done. Null when the phase never comes to wait for them. */
function waitingFor(moment: Moment, playerId: PlayerId): Table | null {
  const table = Table.load(moment.at);
  // One player's phase from the start, such as a presenter's, may play on by its clock without them.
  if (withSomethingToDo(table).every((id) => id === playerId)) return null;
  return waitOnlyFor(table, playerId, moment.phase) && table.offer(playerId) !== null ? table : null;
}

/** Everyone else is done and all but the VIP are away when the VIP kicks the player they waited for. */
function lastIsKicked(moment: Moment, playerId: PlayerId): string[] {
  const table = waitingFor(moment, playerId);
  if (table === null || table.vipId === playerId) return [];
  for (const id of table.roster) if (id !== playerId && id !== table.vipId) table.drop(id);
  table.kick(playerId);
  // A kick may hand others their move back, as when it cancels the votes for whoever left.
  if (table.phase() !== moment.phase || withSomethingToDo(table).length > 0) return [];
  return [`${moment.label}, the last player to act is kicked: the phase goes on with nobody left to act`];
}

/** The first thing wrong in each phase: one mistake would otherwise be told once a round. */
function firstInEachPhase(rehearsal: Rehearsal, check: (moment: Moment) => string[]): string[] {
  const moments = everyVisit(rehearsal);
  return rehearsal.setting.safety.phases.flatMap((phase) => {
    for (const moment of moments) {
      const problem = moment.phase === phase ? check(moment)[0] : undefined;
      if (problem !== undefined) return [problem];
    }
    return [];
  });
}

/** With nobody there to act, a phase keeps the time it had. */
export function checkEmptied(rehearsal: Rehearsal): string[] {
  return firstInEachPhase(rehearsal, emptied);
}

/** A phase is over once a kick leaves nobody with anything to do. */
export function checkLastKicked(rehearsal: Rehearsal): string[] {
  return firstInEachPhase(rehearsal, (moment) => moment.at.roster.flatMap((playerId) => lastIsKicked(moment, playerId)));
}
