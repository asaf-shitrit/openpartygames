// The room tells a change by getting a new state back: the same object means nothing happened, so
// nothing is saved or sent. A rule, a view or a shared helper that edits what it was handed (a sort,
// a push) breaks that without a sound. Here everything a game is handed is frozen, so an edit throws.
import type { GameContext } from "../types";
import type { AnyGameSafety } from "./contract";
import { comeAndGo, MAX_MOVES, openTable, type Moment, type Rehearsal, type Setting } from "./rehearsal";
import { Table } from "./table";

/** Freezes a value all the way down, stopping at what is frozen already: states share most of their parts. */
function freeze<T>(value: T): T {
  if (!(value instanceof Object) || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) freeze(inner);
  return value;
}

/** The context less its rng, which has to roll. */
function freezeContext(ctx: GameContext): GameContext {
  freeze(ctx.players);
  freeze(ctx.connectedIds);
  freeze(ctx.content);
  return ctx;
}

/** The same game, handed nothing it could edit. */
function handsOff(safety: AnyGameSafety): AnyGameSafety {
  const { game } = safety;
  return {
    ...safety,
    game: {
      ...game,
      setup: (ctx) => game.setup(freezeContext(ctx)),
      onAction: (state, playerId, action, ctx) => game.onAction(freeze(state), playerId, freeze(action), freezeContext(ctx)),
      onDeadline: (state, ctx) => game.onDeadline(freeze(state), freezeContext(ctx)),
      onPlayerRemoved: (state, playerId, ctx) => game.onPlayerRemoved(freeze(state), playerId, freezeContext(ctx)),
      onPlayersChanged: (state, ctx) => game.onPlayersChanged?.(freeze(state), freezeContext(ctx)) ?? state,
      hostView: (state, ctx) => game.hostView(freeze(state), ctx),
      playerView: (state, playerId, ctx) => game.playerView(freeze(state), playerId, ctx),
      scores: (state) => game.scores(freeze(state)),
      awards: (state) => game.awards?.(freeze(state)) ?? [],
    },
  };
}

/** A whole game, with a player who comes and goes and every screen drawn after every move. */
function playFrozen(setting: Setting, seed: number): string[] {
  let phase = "setup";
  try {
    const table = openTable(setting, seed);
    for (let moves = 0; moves < MAX_MOVES && table.playing; moves += 1) {
      phase = table.phase() ?? phase;
      comeAndGo(table, moves);
      table.step();
      table.frames();
    }
    return [];
  } catch (error) {
    return [`in "${phase}": ${String(error)}`];
  }
}

function kickFrozen(moment: Moment, safety: AnyGameSafety): string[] {
  const { roster } = moment.at;
  try {
    const table = Table.load({ ...moment.at, safety });
    table.kick(roster.find((id) => id !== table.vipId) ?? "");
    table.frames();
    return [];
  } catch (error) {
    return [`${moment.label}, when a player is kicked: ${String(error)}`];
  }
}

/** Nothing a game is handed is ever edited: not by its rules or views, nor by a helper they share. */
export function checkUntouched({ setting, games, moments }: Rehearsal): string[] {
  const safety = handsOff(setting.safety);
  const played = games.flatMap(({ seed }) => playFrozen({ ...setting, safety }, seed));
  return [...new Set([...played, ...moments.flatMap((moment) => kickFrozen(moment, safety))])];
}
