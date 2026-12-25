// The clock alone has to be able to end every phase: a table that puts its phones down must never
// leave a room that waits forever.
import type { RoomOptions } from "@opg/protocol";
import { openTable, playOut, type Moment, type Rehearsal } from "./rehearsal";
import { Table } from "./table";

const OPTIONS: ReadonlyArray<RoomOptions> = [
  { length: "quick", pace: "normal" },
  { length: "standard", pace: "relaxed" },
];

/** Nobody touches a phone from here on. */
function finishesIdle(moment: Moment): string[] {
  const table = Table.load(moment.at);
  const deadline = table.deadline();
  if (deadline === null) return [`${moment.label}: the phase has no deadline`];
  if (deadline <= table.clock) return [`${moment.label}: the deadline has already passed`];
  const finished = playOut(table, undefined, () => []);
  return finished ? [] : [`${moment.label}: with nobody playing, the game got stuck in "${table.phase() ?? "nothing"}"`];
}

/** Every phone and the TV are gone, so the clock is all that is left. */
function finishesEmpty(moment: Moment): boolean {
  const table = Table.load(moment.at);
  table.abandon();
  return playOut(table, undefined, () => []);
}

function finishesFrom(moment: Moment): string[] {
  return [
    ...finishesIdle(moment),
    ...(finishesEmpty(moment) ? [] : [`${moment.label}: with every phone gone, the game never ends`]),
  ];
}

/** Every phase is reached, ends by itself, and leads to the end of the game. */
export function checkTimers({ setting, moments, missing }: Rehearsal): string[] {
  const unreached = missing.map((phase) => `no bot game ever reached "${phase}"`);
  const slow = OPTIONS.filter((options) => !playOut(openTable(setting, 1, options)));
  return [
    ...unreached,
    ...moments.flatMap(finishesFrom),
    ...slow.map(({ length, pace }) => `a ${length} game at a ${pace} pace never finishes`),
  ];
}
