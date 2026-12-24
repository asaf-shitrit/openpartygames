// Players who leave. Phones drop and come back by token, get kicked, or belong to the VIP, at a
// moment of every phase, and the room has to carry on as if the rest of the table deserved it to.
import type { PlayerId } from "@opg/protocol";
import { LEFT_PLAYER_GRACE_MS } from "../grace";
import { VIP_GRACE_MS } from "../room";
import { phasesGivenBack } from "../testing";
import { contentFor, spread, type Moment, type Rehearsal, type Setting } from "./rehearsal";
import { playWatched, ScoreKeeper } from "./scores";
import { Table } from "./table";

/** A phone that locked for a moment: well inside the grace a phase gives a missing player. */
const BLINK_MS = 1000;
/** The longest a phase takes to be waiting on one player alone. */
const MAX_WAIT_MOVES = 80;
/** How many different players each longer story is told about: the VIP, the last to join and one between. */
const LEAVERS = 3;

// ---------- Back within a moment ----------

/** Everyone else acts until the phase waits on `playerId` alone. False when it moved on instead. */
function waitOnlyFor(table: Table, playerId: PlayerId, phase: string): boolean {
  for (let moves = 0; moves < MAX_WAIT_MOVES; moves += 1) {
    const move = table.nextMove(table.connected().filter((id) => id !== playerId));
    if (move === null) return true;
    table.think();
    table.act(move.playerId, move.action);
    if (table.phase() !== phase) return false;
  }
  return false;
}

/** A player's screen, and the phase it is in. */
function screenOf(table: Table, playerId: PlayerId): string {
  return JSON.stringify([table.phase(), table.view(playerId)]);
}

/** Drops a player, brings them back a second later, and compares their seat, clock and screen. */
function comesBack(table: Table, playerId: PlayerId, where: string): string[] {
  const deadline = table.deadline();
  // Too close to the bell: the phase may rightly end while they are gone.
  if (deadline === null || deadline <= table.clock + BLINK_MS) return [];
  const before = screenOf(table, playerId);
  const idle = table.offer(playerId) === null;
  const { gone, back, seat } = table.blink(playerId, BLINK_MS);
  if (seat !== playerId) return [`${where}: a returning player gets a different seat`];
  const problems: string[] = [];
  if (idle && gone !== deadline) problems.push(`${where}: the phase is cut short when a player with nothing left to do drops`);
  if (back !== deadline) problems.push(`${where}: a player back after a second finds ${(deadline - (back ?? 0)) / 1000}s gone from the phase`);
  if (screenOf(table, playerId) !== before) problems.push(`${where}: a returning player's screen changed`);
  return problems;
}

/** With everyone else done, a player who is gone costs the table the grace and no more. */
function keepsWaiting(table: Table, playerId: PlayerId, where: string): string[] {
  const waits = table.safety.waitsInFull?.includes(table.phase() ?? "") === true;
  if (waits || table.offer(playerId) === null) return [];
  table.drop(playerId);
  const left = (table.deadline() ?? Infinity) - table.clock;
  return left <= LEFT_PLAYER_GRACE_MS ? [] : [`${where}: the table waits ${left / 1000}s for a player who is gone`];
}

/** Tries it twice for each player: right away, and once the phase waits on nobody else. */
function blinks(moment: Moment): string[] {
  return moment.at.roster.flatMap((playerId) => {
    const waiting = Table.load(moment.at);
    const alone = waitOnlyFor(waiting, playerId, moment.phase);
    const where = `${moment.label}, everyone else done`;
    const later = alone ? [...keepsWaiting(Table.load(waiting.save()), playerId, where), ...comesBack(waiting, playerId, where)] : [];
    return comesBack(Table.load(moment.at), playerId, moment.label).concat(later);
  });
}

/** Every player drops and returns before every move of a whole game, in time and just too late. */
function wholeGame(setting: Setting): string[] {
  const { safety, players, sharedScreen } = setting;
  try {
    phasesGivenBack({ game: safety.game, content: contentFor(setting), players, sharedScreen, seed: 1 });
    return [];
  } catch (error) {
    return [String(error)];
  }
}

// ---------- Gone for longer ----------

function told(story: string, keeper: ScoreKeeper): string[] {
  return Array.from(keeper.problems, (problem) => `${story}: ${problem}`);
}

/** The end of every story: the game finished, and its scores held up all the way. */
function ending(table: Table, keeper: ScoreKeeper, story: string): string[] {
  const finished = playWatched(table, keeper);
  const problems = told(story, keeper);
  if (!finished) problems.push(`${story}: the game got stuck in "${table.phase() ?? "nothing"}"`);
  else if (table.result()?.completed !== true) problems.push(`${story}: the game broke off`);
  return problems;
}

function leavesForGood(moment: Moment, playerId: PlayerId): string[] {
  const table = Table.load(moment.at);
  const keeper = new ScoreKeeper(table);
  const wasVip = table.vipId === playerId;
  const leftAt = table.clock;
  table.drop(playerId);
  keeper.check();
  const problems = ending(table, keeper, `${moment.label}, ${wasVip ? "the VIP" : "a player"} leaves for good`);
  const graceOver = table.clock - leftAt >= VIP_GRACE_MS;
  if (wasVip && graceOver && table.vipId === playerId) problems.push(`${moment.label}: nobody took over from a VIP who left`);
  return problems;
}

/** Gone until the room is in another phase, then back by token to play the rest. */
function missesAPhase(moment: Moment, playerId: PlayerId): string[] {
  const story = `${moment.label}, a player misses the rest of the phase and returns`;
  const table = Table.load(moment.at);
  const keeper = new ScoreKeeper(table);
  table.drop(playerId);
  keeper.check();
  while (table.phase() === moment.phase && table.step() !== null) keeper.check();
  if (!table.playing) return told(story, keeper);
  const seat = table.rejoin(playerId);
  keeper.check();
  const seated = seat === playerId && table.view(playerId) !== null;
  return [...(seated ? [] : [`${story}: they lost their seat`]), ...ending(table, keeper, story)];
}

/** The VIP kicks a player. With too few left the room ends the game; otherwise the rest play on. */
function isKicked(moment: Moment, playerId: PlayerId): string[] {
  const story = `${moment.label}, a player is kicked`;
  const table = Table.load(moment.at);
  const keeper = new ScoreKeeper(table);
  const sent = table.kick(playerId);
  const problems = sent.effects.some((effect) => effect.type === "disconnect-player") ? [] : [`${story}: their phone stays connected`];
  if (table.rejoin(playerId) === playerId) problems.push(`${story}: their old token still opens their seat`);
  if (table.roster.length < table.safety.game.minPlayers) {
    if (table.playing || table.result()?.completed !== false) problems.push(`${story}: the game goes on with too few players`);
    return problems;
  }
  keeper.check();
  return [...problems, ...ending(table, keeper, story)];
}

/** The latest moment of each visit to a phase: longer stories run to the end, so one a visit is plenty. */
function latestOfEachVisit(moments: readonly Moment[]): Moment[] {
  return moments.filter((moment, at) => moments[at + 1]?.visit !== moment.visit);
}

function longerStories(moment: Moment): string[] {
  const { roster, vipId } = Table.load(moment.at);
  const leavers = spread(roster, LEAVERS);
  return [
    ...leavers.flatMap((playerId) => leavesForGood(moment, playerId)),
    ...leavers.flatMap((playerId) => missesAPhase(moment, playerId)),
    ...leavers.filter((playerId) => playerId !== vipId).flatMap((playerId) => isKicked(moment, playerId)),
  ];
}

/** A returning player gets their seat, their screen and the phase's own deadline back. */
export function checkReturns({ setting, moments }: Rehearsal): string[] {
  return [...new Set([...wholeGame(setting), ...moments.flatMap(blinks)])];
}

/** Whoever leaves, however and whenever, the game goes on to its end with its scores intact. */
export function checkDepartures({ moments }: Rehearsal): string[] {
  return [...new Set(latestOfEachVisit(moments).flatMap(longerStories))];
}
