// What a phase does when there is nobody left to wait for: every phone gone, before or after somebody
// acted, or the last player it waited on kicked. These can go wrong for one seat only, such as when
// the VIP is the artist, so they look at every visit to a phase and not just the first and the last.
import type { PlayerId } from "@opg/protocol";
import { changedField } from "./diff";
import { waitOnlyFor } from "./drops";
import { everyVisit, MAX_MOVES, type Moment, type Rehearsal } from "./rehearsal";
import { Table } from "./table";

function withSomethingToDo(table: Table): PlayerId[] {
  return table.roster.filter((playerId) => table.offer(playerId) !== null);
}

/** One player's phase is left out of some rules: it may well move on, or play differently, without them. */
function waitsOnMany(table: Table): boolean {
  return withSomethingToDo(table).length > 1;
}

/** Every phone drops at once, in join order and the other way round. */
function emptied(moment: Moment): string[] {
  if (!waitsOnMany(Table.load(moment.at))) return [];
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

/** What the TV shows once the phase's time has run out, with nobody but `here` still connected. */
function afterTheBell(sent: Table, phase: string, here: readonly PlayerId[]): string {
  const table = Table.load(sent.save());
  for (const playerId of table.roster) if (!here.includes(playerId)) table.drop(playerId);
  for (let waits = 0; waits < MAX_MOVES && table.phase() === phase; waits += 1) if (!table.wait()) break;
  return JSON.stringify(table.stage());
}

/** One player acts, then all phones but one drop, or all of them, and the timer runs out. */
function sentThenDropped(moment: Moment): string[] {
  const table = Table.load(moment.at);
  const move = waitsOnMany(table) ? table.nextMove() : null;
  if (move === null) return [];
  table.think();
  table.act(move.playerId, move.action);
  if (table.phase() !== moment.phase) return [];
  const allHere = afterTheBell(table, moment.phase, table.roster);
  return [[], ...table.roster.map((playerId) => [playerId])].flatMap((here) => {
    const at = changedField(allHere, afterTheBell(table, moment.phase, here));
    const who = here.length === 0 ? "every phone drops" : "all phones but one drop";
    return at === null ? [] : [`${moment.label}, "${move.action.type}" is sent and ${who}: once the time is up the TV's \`${at}\` is not what it would have been`];
  });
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

/** What a player sent counts, whoever's phone is gone when the time runs out. */
export function checkSentKept(rehearsal: Rehearsal): string[] {
  return firstInEachPhase(rehearsal, sentThenDropped);
}
