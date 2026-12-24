// Secrecy, checked by comparing two rooms that differ in one secret and nothing else. Whatever a
// screen shows that depends on the secret differs between them, whichever field it sits in, so no
// rule here has to know what a view looks like.
import type { PlayerId } from "@opg/protocol";
import { createRng } from "../rng";
import type { ActionSecrecy, DealtSecret, SafeView, SecretAction } from "./contract";
import { firstDifference } from "./diff";
import { spread, type Beat, type Moment, type Rehearsal } from "./rehearsal";
import { Table, TV, type Frame, type Move } from "./table";

/** How far two rooms are played side by side. Every secret is out long before this. */
const MAX_TOGETHER = 60;
/** How often a bot is asked again for a different answer. */
const MAX_TRIES = 20;
const SENDERS_PER_ACTION = 3;

/** The first field that differs on each screen of two rooms, but for the screens of `exempt`. */
function leaks(a: Table, b: Table, exempt: readonly PlayerId[]): string[] {
  const others: Frame[] = b.frames();
  return a.frames().flatMap((frame, index) => {
    const at = firstDifference(frame.json, others[index]?.json ?? "null");
    return at === null || exempt.includes(frame.viewer) ? [] : [`${whose(a, frame.viewer)} \`${at}\``];
  });
}

function whose(table: Table, viewer: string): string {
  if (viewer === TV) return "the TV's";
  return viewer === table.lateId ? "a late joiner's" : "another phone's";
}

// ---------- What players send ----------

/** A different action of the same type that the rules also take, or null when the bot has only one. */
function otherAction(beat: Beat & { move: Move }): Move["action"] | null {
  const { playerId, action } = beat.move;
  for (let seed = 1; seed <= MAX_TRIES; seed += 1) {
    const table = Table.load(beat.before);
    const other = table.offer(playerId, createRng(seed));
    if (other?.type !== action.type || JSON.stringify(other) === JSON.stringify(action)) continue;
    if (table.act(playerId, other)) return other;
  }
  return null;
}

/** The phones the game may show this action to before the room sees it. */
function handedTo(table: Table, secret: SecretAction<SafeView>, senderId: PlayerId): PlayerId[] {
  return table.roster.filter((id) => {
    const view = table.view(id);
    return view !== null && secret.handedTo?.(view, senderId) === true;
  });
}

interface Comparison {
  compared: boolean;
  found: string[];
}

/** Plays two rooms on in step, the sender idle in both, until the phase that shows the secret. */
function compareUntilShown(beat: Beat & { move: Move }, other: Move["action"], secret: SecretAction<SafeView>): Comparison {
  const { playerId, action } = beat.move;
  // The sender's own answer came out of these bots' dice. Rolled on from there, the next bot would
  // write the very same one, and be told it is taken in one room only.
  const saved = { ...beat.before, bots: beat.before.bots ^ 0x5bd1e995 };
  const a = Table.load(saved);
  const b = Table.load(saved);
  a.act(playerId, action);
  b.act(playerId, other);
  let compared = false;
  for (let moves = 0; moves < MAX_TOGETHER; moves += 1) {
    const phase = a.phase();
    if (phase === null || secret.shownIn.includes(phase)) break;
    compared = true;
    const found = leaks(a, b, [playerId, ...handedTo(a, secret, playerId)]);
    if (found.length > 0) return { compared, found: found.map((leak) => `"${action.type}" sent in "${beat.phase}" changes ${leak} in "${phase}"`) };
    const others = a.connected().filter((id) => id !== playerId);
    a.step(others);
    b.step(others);
  }
  return { compared, found: [] };
}

function isPlayed(beat: Beat): beat is Beat & { move: Move } {
  return beat.move !== "wait";
}

/** The moves to try: some from the first phase that takes the action, and some from the whole game. */
function sendersOf(type: string, games: Rehearsal["games"]): Array<Beat & { move: Move }> {
  const sent = games.flatMap((game) => game.beats).filter(isPlayed).filter((beat) => beat.move.action.type === type);
  const firstVisit = sent.filter((beat) => beat.phase === sent[0]?.phase && beat.visit === sent[0]?.visit);
  return [...new Set([...spread(firstVisit, SENDERS_PER_ACTION), ...spread(sent, SENDERS_PER_ACTION)])];
}

function checkAction(type: string, secrecy: ActionSecrecy<SafeView>, { games }: Rehearsal): string[] {
  if (secrecy === "open") return [];
  const comparisons = sendersOf(type, games).flatMap((beat) => {
    const other = otherAction(beat);
    return other === null ? [] : [compareUntilShown(beat, other, secrecy)];
  });
  if (!comparisons.some((each) => each.compared)) {
    return [`"${type}" was never compared: the bots send no two different ones, or it is shown at once (then it is "open")`];
  }
  return comparisons.flatMap((each) => each.found);
}

/** What a player sends reaches no other screen until the phase that shows it. */
export function checkPlayedSecrets(rehearsal: Rehearsal): string[] {
  const actions = Object.entries(rehearsal.setting.safety.actions);
  return [...new Set(actions.flatMap(([type, secrecy]) => checkAction(type, secrecy, rehearsal)))];
}

// ---------- What the game deals ----------

/** Null when this moment holds no such secret, or nobody it is a secret from. */
function compareDealt(name: string, secret: DealtSecret<{ phase: string }>, moment: Moment): string[] | null {
  const table = Table.load(moment.at);
  const state = table.state();
  const changed = secret.change(state);
  if (changed === null || JSON.stringify(changed) === JSON.stringify(state)) return null;
  const found = leaks(table, table.withState(changed), secret.knownBy?.(state) ?? []);
  return found.map((leak) => `${name} shows in ${leak} in "${moment.phase}"`);
}

/** What the game dealt reaches nobody it is a secret from, in any phase. */
export function checkDealtSecrets({ setting, moments }: Rehearsal): string[] {
  const found = Object.entries(setting.safety.dealt).flatMap(([name, secret]) => {
    const compared = moments.map((moment) => compareDealt(name, secret, moment)).filter((leak) => leak !== null);
    return compared.length > 0 ? compared.flat() : [`${name} was never a secret: \`change\` returned nothing new`];
  });
  return [...new Set(found)];
}
