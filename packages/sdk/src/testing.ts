// Test harness for games and RoomCore. Bots drive the real room engine the same way
// phones do: they read their own playerView and send actions, never poking at state.
// The clock is fake — it only moves when every bot is waiting, to the next deadline.

import type {
  ActiveGameView,
  GameResultSummary,
  PlayerId,
  RoomOptions,
  ServerMessage,
} from "@opg/protocol";
import type { z } from "zod";
import { mergeContent } from "./content";
import { createRng } from "./rng";
import { createRoom, restoreRoom } from "./room";
import type {
  AnyGame,
  Caller,
  ContentKind,
  ContentSource,
  GameContent,
  GameDefinition,
  PackMeta,
  PlaythroughOptions,
  PlaythroughResult,
  Rng,
  RoomCore,
  RoomEffect,
} from "./types";

// ---------- In-memory content ----------

export interface MemoryPack {
  meta: PackMeta;
  content: GameContent;
}

/** In-memory ContentSource for tests: packs are listed as-is; loadContent merges enabled ids. */
export function createMemoryContentSource(
  packs: readonly MemoryPack[],
): ContentSource {
  return {
    async listPacks(): Promise<PackMeta[]> {
      return packs.map((p) => ({ ...p.meta }));
    },
    async loadContent(
      kind: ContentKind,
      packIds: string[],
    ): Promise<GameContent> {
      const wanted = new Set(packIds);
      return mergeContent(
        kind,
        packs.filter((p) => wanted.has(p.meta.id)).map((p) => p.content),
      );
    },
  };
}

// ---------- Bot playthrough ----------

type PlayerWelcome = Extract<ServerMessage, { t: "welcome"; role: "player" }>;
type FinishedEffect = Extract<RoomEffect, { type: "game-finished" }>;

const DISCONNECT_STEP = 2;
const REJOIN_STEP = 4;
const MAX_STUCK_STEPS = 3;
const ROOM_CODE = "BCDF";
const HOST_TOKEN = "host-secret";
const CONTENT_PACK_ID = "pack-test";

function findWelcome(reply: ServerMessage[]): PlayerWelcome | null {
  for (const m of reply) {
    if (m.t === "welcome" && m.role === "player") return m;
  }
  return null;
}

function findFinished(effects: RoomEffect[]): FinishedEffect | null {
  for (const e of effects) {
    if (e.type === "game-finished") return e;
  }
  return null;
}

/** Whether the room has a host screen connected, read from the persisted snapshot. */
function hostConnectedIn(room: RoomCore): boolean {
  // The snapshot's data is the engine's JSON state; hostConnected is a top-level boolean in it.
  return JSON.parse(room.snapshot().data).hostConnected === true;
}

/** Live game scores, read from the persisted snapshot (works mid-game). */
function liveScores(
  room: RoomCore,
  game: AnyGame,
): Record<PlayerId, number> | null {
  try {
    // The snapshot's data is the engine's JSON state; read the running game's state from it.
    const persisted = JSON.parse(room.snapshot().data);
    const state = persisted.game?.state;
    if (state === undefined) return null;
    return game.scores(state);
  } catch {
    return null;
  }
}

/** A room with its game started and a bot in every seat, all at time 0. */
export interface BotSession {
  room: RoomCore;
  sharedScreen: boolean;
  playerIds: PlayerId[];
  tokens: Map<PlayerId, string>;
  log: string[];
}

function validatePlaythrough(options: PlaythroughOptions): void {
  if (options.players < 1) {
    throw new Error("runBotPlaythrough needs at least one player");
  }
  if (options.disconnectRejoin === true && options.players < 2) {
    throw new Error("disconnectRejoin needs at least two players");
  }
}

/** Creates the room, joins the bots and picks the game, and leaves the lobby waiting for the start. */
export function seatBots(options: PlaythroughOptions): BotSession {
  let tokenSeq = 0;
  const newToken = (): string => `tok-${tokenSeq++}`;
  const sharedScreen = options.sharedScreen ?? true;
  const room = createRoom({
    code: ROOM_CODE,
    hostToken: HOST_TOKEN,
    games: [options.game],
    seed: options.seed,
    now: 0,
    newToken,
    sharedScreen,
  });
  const log: string[] = [];
  // A no-TV room has no host screen, so nothing ever says host-hello.
  if (sharedScreen) {
    room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
  }
  // start-game requires at least one enabled pack that matches the game's content kind.
  room.setPackCatalog(
    [
      {
        id: CONTENT_PACK_ID,
        name: "Test Pack",
        kind: options.game.contentKind,
        rating: "family",
        language: "en",
        itemCount: options.content.items.length,
      },
    ],
    0,
  );

  const playerIds: PlayerId[] = [];
  const tokens = new Map<PlayerId, string>();
  for (let i = 0; i < options.players; i++) {
    const res = room.handle(
      { kind: "anonymous" },
      { t: "join", name: `Bot${i + 1}` },
      0,
    );
    const welcome = findWelcome(res.reply);
    if (!welcome) {
      throw new Error(
        `Bot${i + 1} could not join: ${JSON.stringify(res.reply)}`,
      );
    }
    playerIds.push(welcome.playerId);
    tokens.set(welcome.playerId, welcome.token);
    log.push(`joined Bot${i + 1} as ${welcome.playerId}`);
  }

  const [vipId] = playerIds;
  if (vipId === undefined) throw new Error("no bot joined the room");
  const vip: Caller = { kind: "player", playerId: vipId };
  room.handle(vip, { t: "pick-game", gameId: options.game.id }, 0);
  room.handle(vip, { t: "set-room-options", ...options.options }, 0);
  return { room, sharedScreen, playerIds, tokens, log };
}

/** The same room with the game started on the supplied content. */
export function openBotSession(options: PlaythroughOptions): BotSession {
  const session = seatBots(options);
  const { room, playerIds, log } = session;
  const vip: Caller = { kind: "player", playerId: playerIds[0] ?? "" };
  const startRes = room.handle(vip, { t: "start-game" }, 0);
  if (!startRes.effects.some((e) => e.type === "load-content")) {
    throw new Error(
      `start-game did not request content: ${JSON.stringify(startRes.reply)}`,
    );
  }
  room.beginGame(options.content, 0, startIdOf(startRes.effects));
  log.push(`started ${options.game.id} with ${options.players} players`);
  return session;
}

/**
 * The stage a player reads must be the host view, byte for byte, in a no-TV room, and
 * absent in a shared-screen room (plan/0004-no-tv-mode.md §4). Checked on every view a bot
 * reads, so every phase a playthrough reaches is covered for every game that runs one.
 */
function checkStage(
  room: RoomCore,
  sharedScreen: boolean,
  game: ActiveGameView,
  clock: number,
): void {
  const expected = sharedScreen ? null : (room.hostView(clock).game?.view ?? null);
  if (JSON.stringify(game.stage) === JSON.stringify(expected)) return;
  throw new Error(
    `stage is not the host view (sharedScreen=${sharedScreen}): ${JSON.stringify(game.stage)}`,
  );
}

/** One bot playthrough: drives turns, rejoin, deadlines and the step budget. */
class BotPlaythrough {
  private readonly room: RoomCore;
  private readonly sharedScreen: boolean;
  private readonly game: AnyGame;
  private readonly playerIds: PlayerId[];
  private readonly tokens: Map<PlayerId, string>;
  private readonly botRng: Rng;
  private readonly maxSteps: number;
  private readonly target: PlayerId | null;
  private readonly log: string[];

  private clock = 0;
  private steps = 0;
  private stepsInGame = 0;
  private cursor = 0;
  private stuck = 0;
  private finished = false;
  private stopped = false;
  private detachedId: PlayerId | null = null;
  private detachedScore = 0;
  private rejoinedPlayerId: PlayerId | null = null;

  constructor(options: PlaythroughOptions, session: BotSession) {
    this.room = session.room;
    this.sharedScreen = session.sharedScreen;
    this.playerIds = session.playerIds;
    this.tokens = session.tokens;
    this.log = session.log;
    this.game = options.game;
    this.maxSteps = options.maxSteps ?? 500;
    this.target =
      options.disconnectRejoin === true ? (session.playerIds[1] ?? null) : null;
    this.botRng = createRng((options.seed ^ 0x9e3779b9) >>> 0);
  }

  /** `beforeStep` sees the clock as each step begins. */
  run(beforeStep: (clock: number) => void = () => {}): void {
    while (this.steps < this.maxSteps && !this.finished && !this.stopped) {
      beforeStep(this.clock);
      this.step();
    }
  }

  private step(): void {
    this.steps++;
    this.stepsInGame++;
    this.handleRejoin();
    if (!this.botTurn()) this.waitForAction();
  }

  private handleRejoin(): void {
    if (this.target === null || this.rejoinedPlayerId !== null) return;
    if (this.detachedId === null) this.maybeDisconnect(this.target);
    else this.maybeRejoin(this.detachedId);
  }

  private maybeDisconnect(target: PlayerId): void {
    if (this.stepsInGame < DISCONNECT_STEP) return;
    this.detachedScore = liveScores(this.room, this.game)?.[target] ?? 0;
    this.room.setConnected(target, false, this.clock);
    this.detachedId = target;
    this.log.push(`disconnected ${target} at step ${this.stepsInGame}`);
  }

  private maybeRejoin(id: PlayerId): void {
    if (this.stepsInGame < REJOIN_STEP) return;
    const after = this.rejoinAndReadScore(id);
    if (after < this.detachedScore) {
      throw new Error(
        `score decreased across rejoin: ${this.detachedScore} -> ${after}`,
      );
    }
    this.rejoinedPlayerId = id;
    this.detachedId = null;
    this.log.push(
      `rejoined ${id} at step ${this.stepsInGame} with score ${after}`,
    );
  }

  private rejoinAndReadScore(id: PlayerId): number {
    const token = this.tokens.get(id);
    if (token === undefined) throw new Error(`no rejoin token for ${id}`);
    const res = this.room.handle(
      { kind: "anonymous" },
      { t: "join", name: "Rejoin", token },
      this.clock,
    );
    const welcome = findWelcome(res.reply);
    if (!welcome || welcome.playerId !== id) {
      throw new Error(
        `rejoin did not keep player id (${id}): ${JSON.stringify(res.reply)}`,
      );
    }
    return liveScores(this.room, this.game)?.[id] ?? 0;
  }

  /** Runs one round-robin turn; returns true when a bot acted. */
  private botTurn(): boolean {
    for (let i = 0; i < this.playerIds.length; i++) {
      const index = (this.cursor + i) % this.playerIds.length;
      const pid = this.playerIds[index];
      if (pid === undefined || pid === this.detachedId) continue;
      const view = this.room.playerView(pid, this.clock);
      if (!view.game) continue;
      checkStage(this.room, this.sharedScreen, view.game, this.clock);
      const action = this.game.bot(view.game.view, this.botRng);
      if (action === null || action === undefined) continue;
      const res = this.room.handle(
        { kind: "player", playerId: pid },
        { t: "game-action", action },
        this.clock,
      );
      this.cursor = (index + 1) % this.playerIds.length;
      this.noteFinished(res.effects);
      return true;
    }
    return false;
  }

  private noteFinished(effects: RoomEffect[]): void {
    if (findFinished(effects)?.completed !== true) return;
    this.finished = true;
    this.log.push(`finished at step ${this.stepsInGame}`);
  }

  private waitForAction(): void {
    if (this.finished) return;
    const deadline = this.room.nextDeadline();
    if (deadline !== null && deadline > this.clock) {
      this.clock = deadline;
      this.stuck = 0;
      // Games usually end on a timer (the last result phase), so the tick can finish the game too.
      this.noteFinished(this.room.tick(this.clock).effects);
      return;
    }
    this.stuck++;
    if (this.stuck > MAX_STUCK_STEPS) {
      this.log.push("no bot acted and the clock cannot advance; stopping");
      this.stopped = true;
    }
  }

  result(): PlaythroughResult {
    const lastResult = this.room.hostView(this.clock).lastResult;
    const fields = resultFields(
      lastResult,
      liveScores(this.room, this.game) ?? {},
    );
    return {
      finished: this.finished,
      steps: this.steps,
      ...fields,
      rejoinedPlayerId: this.rejoinedPlayerId,
      hostConnected: hostConnectedIn(this.room),
      log: this.log,
    };
  }
}

/** The score/winner/award fields for a playthrough result, falling back to live state. */
function resultFields(
  lastResult: GameResultSummary | null,
  fallbackScores: Record<PlayerId, number>,
) {
  return {
    scores: lastResult?.scores ?? fallbackScores,
    winnerIds: lastResult?.winnerIds ?? [],
    awards: lastResult?.awards ?? [],
  };
}

/**
 * Drives one full game with bot players. Bots act one at a time in round-robin order on
 * their own playerView; when nobody can act, the fake clock jumps to nextDeadline and
 * tick() runs. With disconnectRejoin, bot 2 drops mid-game and rejoins by token.
 */
export function runBotPlaythrough(
  options: PlaythroughOptions,
): PlaythroughResult {
  validatePlaythrough(options);
  const session = openBotSession(options);
  const playthrough = new BotPlaythrough(options, session);
  playthrough.run();
  return playthrough.result();
}

// ---------- Back-to-back games ----------

/** Which start a "start-game" asked content for: `beginGame` and `abortStart` answer to that one. */
export function startIdOf(effects: readonly RoomEffect[]): number {
  const load = effects.find((effect) => effect.type === "load-content");
  if (!load) throw new Error("the room did not ask for content");
  return load.startId;
}

export interface GamesInARowOptions<State, Action extends z.core.util.JSONType, HostView, PlayerView, C extends GameContent> {
  game: GameDefinition<State, Action, HostView, PlayerView, C>;
  /** What the adapter loads for every start: the enabled packs, whole, as in production. */
  content: C;
  players: number;
  seed: number;
  /** How many games the room plays, one after the other. */
  games: number;
}

/**
 * Starts several games in one room, the VIP ending each to start the next, and returns the state
 * each `setup` built: what was really dealt, whatever the game reports in `usedContentIds`.
 * Throws when a start does not leave the room in a running game.
 */
export function startGamesInARow<State, Action extends z.core.util.JSONType, HostView, PlayerView, C extends GameContent>(
  options: GamesInARowOptions<State, Action, HostView, PlayerView, C>,
): State[] {
  const { game, content, players, seed, games } = options;
  const states: State[] = [];
  const recording: typeof game = {
    ...game,
    setup(ctx) {
      const state = game.setup(ctx);
      states.push(state);
      return state;
    },
  };
  const { room, playerIds } = openBotSession({ game: recording, content, players, seed });
  const [vipId] = playerIds;
  if (vipId === undefined) throw new Error("startGamesInARow needs at least one player");
  const vip: Caller = { kind: "player", playerId: vipId };
  for (let played = 1; played < games; played++) {
    room.handle(vip, { t: "end-game" }, 0);
    const { effects } = room.handle(vip, { t: "start-game" }, 0);
    room.beginGame(content, 0, startIdOf(effects));
    if (room.hostView(0).phase !== "in-game") throw new Error(`game ${played + 1} did not start`);
  }
  return states;
}

/** Every host and player view a bot playthrough builds, as JSON, for tests of what may not leak. */
export function viewsOfPlaythrough(options: PlaythroughOptions): string[] {
  const { game } = options;
  const views: string[] = [];
  const recording: AnyGame = {
    ...game,
    noTv: true,
    hostView(state, ctx) {
      const view = game.hostView(state, ctx);
      views.push(JSON.stringify(view));
      return view;
    },
    playerView(state, playerId, ctx) {
      const view = game.playerView(state, playerId, ctx);
      views.push(JSON.stringify(view));
      return view;
    },
  };
  // With no shared screen the harness builds the host view on every step, as every phone's stage;
  // `noTv` above lets a TV-only game start that way.
  const { finished } = runBotPlaythrough({ ...options, game: recording, sharedScreen: false });
  if (!finished) throw new Error(`${game.id} did not finish, so its last views were never built`);
  return views;
}

// ---------- Phase timers ----------

export interface PhaseLength {
  phase: string;
  /** How long the phase's timer gives, or null when it has none. */
  ms: number | null;
  /** When its main beat has landed (`GameDefinition.nextAfterMs`). */
  nextMs: number | null;
}

export interface PhaseLengthsOptions<State extends { phase: string }, Action extends z.core.util.JSONType, HostView, PlayerView, C extends GameContent> {
  game: GameDefinition<State, Action, HostView, PlayerView, C>;
  content: C;
  players: number;
  seed: number;
  options?: Partial<RoomOptions>;
}

/** Every phase a bot playthrough enters, in order, with the timer it was given on the way in. */
export function phaseLengths<State extends { phase: string }, Action extends z.core.util.JSONType, HostView, PlayerView, C extends GameContent>(
  options: PhaseLengthsOptions<State, Action, HostView, PlayerView, C>,
): PhaseLength[] {
  const { game } = options;
  const phases: PhaseLength[] = [];
  const note = (state: State, now: number): State => {
    if (game.isOver(state) || phases.at(-1)?.phase === state.phase) return state;
    const deadline = game.nextDeadline(state);
    phases.push({
      phase: state.phase,
      ms: deadline === null ? null : deadline - now,
      nextMs: game.nextAfterMs?.(state) ?? null,
    });
    return state;
  };
  const recording: typeof game = {
    ...game,
    setup: (ctx) => note(game.setup(ctx), ctx.now),
    onAction: (state, playerId, action, ctx) => note(game.onAction(state, playerId, action, ctx), ctx.now),
    onDeadline: (state, ctx) => note(game.onDeadline(state, ctx), ctx.now),
  };
  const { finished } = runBotPlaythrough({ ...options, game: recording, maxSteps: 6000 });
  if (!finished) throw new Error(`${game.id} did not finish, so its last phases were never reached`);
  return phases;
}

// ---------- Dropping and coming back ----------

/** How long a blinking phone is gone, and how long it then stays before it blinks again. */
const BLINK_MS = 1_000;
const BLINKS = 2;

/** What a phone that dropped and came back by token found. */
export interface Blink {
  /** The phase's deadline while they were gone, and after they came back. */
  gone: number | null;
  back: number | null;
  /** The seat the room gave them. */
  seat: PlayerId | null;
}

function deadlineAt(room: RoomCore, at: number): number | null {
  return room.hostView(at).game?.deadline ?? null;
}

/** Drops a player and brings them back by token `awayFor` ms later. */
export function blink(
  room: RoomCore,
  { playerId, token }: { playerId: PlayerId; token: string },
  at: number,
  awayFor: number = BLINK_MS,
): Blink {
  room.setConnected(playerId, false, at);
  const gone = deadlineAt(room, at);
  const backAt = at + awayFor;
  const { reply } = room.handle({ kind: "anonymous" }, { t: "join", name: "Rejoin", token }, backAt);
  return { gone, back: deadlineAt(room, backAt), seat: findWelcome(reply)?.playerId ?? null };
}

/**
 * Every phase of a bot playthrough whose timer shortens when one phone drops, in the order they
 * first come up. Before each step every player in turn drops and rejoins by token, twice, in a
 * copy of the room, so the playthrough itself is undisturbed. Throws when a player's return does
 * not leave the phase the deadline it had before they dropped, or when one who returns after the
 * shortened timer ran out, but before the alarm closed the phase, opens that phase again.
 */
export function phasesGivenBack(options: PlaythroughOptions): string[] {
  const phases = new Set<string>();
  const session = openBotSession(options);

  const blinkEveryone = (clock: number): void => {
    const snapshot = session.room.snapshot();
    const copy = (): RoomCore => restoreRoom(snapshot, [options.game], () => "unused");
    // The snapshot's data is the engine's JSON state; every game names its phase in its own state.
    const { game } = JSON.parse(snapshot.data);
    for (const [playerId, token] of session.tokens) {
      const seat = { playerId, token };
      const room = copy();
      let cutTo: number | null = null;
      for (let i = 0; i < BLINKS; i++) {
        const { gone, back } = blink(room, seat, clock + i * 2 * BLINK_MS);
        cutTo ??= gone;
        if (back === game.deadline) continue;
        throw new Error(
          `${options.game.id} ${game.state.phase}: due at ${game.deadline}, ${gone} once ${playerId} dropped at ${clock}, ${back} after they came back`,
        );
      }
      if (cutTo === null || cutTo === game.deadline) continue;
      phases.add(game.state.phase);
      const { back } = blink(copy(), seat, clock, cutTo - clock);
      if (back === cutTo) continue;
      throw new Error(
        `${options.game.id} ${game.state.phase}: over at ${cutTo} without ${playerId}, and open until ${back} once they came back then`,
      );
    }
  };

  const playthrough = new BotPlaythrough({ ...options, maxSteps: 6000 }, session);
  playthrough.run(blinkEveryone);
  if (!playthrough.result().finished) {
    throw new Error(`${options.game.id} did not finish, so its last phases were never reached`);
  }
  return [...phases];
}

// ---------- Advertised length ----------

/** How far a game's `minutes` may sit from its nominal length (plan 0002 slice 6). */
export const MINUTES_TOLERANCE = 0.2;

/** True when `minutes` is within MINUTES_TOLERANCE of `nominalMs`, the length its phase constants add up to. */
export function minutesMatchLength(minutes: number, nominalMs: number): boolean {
  const nominalMinutes = nominalMs / 60_000;
  return Math.abs(minutes - nominalMinutes) <= nominalMinutes * MINUTES_TOLERANCE;
}
