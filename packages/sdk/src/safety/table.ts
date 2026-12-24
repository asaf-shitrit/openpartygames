// A table of bots around one real room. Every rule of the safety suite drives this, so nothing it
// checks goes around the room: joins, rejoins, kicks and actions are the messages phones send,
// and they pass the same parser. The clock is fake and moves only when the table moves it.
import {
  parseClientMessage,
  type ClientMessage,
  type GameResultSummary,
  type HostRoomView,
  type PlayerId,
  type PlayerRoomView,
  type RoomOptions,
  type ServerMessage,
} from "@opg/protocol";
import { z } from "zod";
import { createRng, restoreRng, type SeededRng } from "../rng";
import { createRoom, restoreRoom } from "../room";
import { blink, type Blink } from "../testing";
import type { Caller, GameContent, HandleResult, RoomCommand, RoomCore } from "../types";
import type { AnyGameSafety, SafeView, WireAction } from "./contract";

const HOST_TOKEN = "host-secret";
const PACK_ID = "pack-safety";
const START = 1_700_000_000_000;
/** How long a bot takes over one action. */
const THINK_MS = 250;

const safeViewSchema = z.looseObject({ phase: z.string(), totals: z.record(z.string(), z.number()) });
const safeStateSchema = z.looseObject({ phase: z.string() });

export type Json = z.core.util.JSONType;

export interface TableOptions {
  safety: AnyGameSafety;
  content: GameContent;
  players: number;
  seed: number;
  /** False for a room with no TV, where every phone carries the stage. */
  sharedScreen: boolean;
  options?: Partial<RoomOptions>;
}

/** The viewer of the TV's frame. Every other viewer is a player's id. */
export const TV = "TV";

/** What one screen was sent. */
export interface Frame {
  viewer: PlayerId;
  json: string;
}

/** One move of a game: a bot's action, or the clock running to the next deadline. */
export interface Move {
  playerId: PlayerId;
  action: WireAction;
}

/** A room frozen at one moment, to come back to as often as a rule likes. */
export interface SavedTable {
  safety: AnyGameSafety;
  data: string;
  clock: number;
  tokenSeq: number;
  bots: number;
  roster: PlayerId[];
  lateId: PlayerId | null;
  tokens: Map<PlayerId, string>;
}

function seatOf(reply: readonly ServerMessage[]): { playerId: PlayerId; token: string } {
  for (const message of reply) {
    if (message.t === "welcome" && message.role === "player") return message;
  }
  throw new Error(`the room gave no seat: ${JSON.stringify(reply)}`);
}

export class Table {
  readonly safety: AnyGameSafety;
  private room: RoomCore;
  private now: number;
  /** The TV's view since the last change. Rules ask for it several times a move. */
  private shown: HostRoomView | null = null;
  /** The players dealt into the game and still in it, in join order. */
  roster: PlayerId[];
  /** Someone who joined after the start, when the room had a seat left. */
  readonly lateId: PlayerId | null;
  private readonly nextToken: { seq: number };
  private readonly bots: SeededRng;
  private readonly tokens: Map<PlayerId, string>;

  /** `live` is a room that has never been saved, with the counter its tokens come from. */
  private constructor(saved: SavedTable, live?: { room: RoomCore; nextToken: { seq: number } }) {
    this.safety = saved.safety;
    this.now = saved.clock;
    this.nextToken = live?.nextToken ?? { seq: saved.tokenSeq };
    this.bots = restoreRng(saved.bots);
    this.roster = [...saved.roster];
    this.lateId = saved.lateId;
    this.tokens = new Map(saved.tokens);
    this.room = live?.room ?? this.restored(saved.data);
  }

  /**
   * A room with its game dealt, and a late joiner watching when there is a seat for one. It is the
   * room itself, never saved, so nothing in it has been through JSON yet.
   */
  static open(options: TableOptions): Table {
    const { safety, content, players, sharedScreen } = options;
    const nextToken = { seq: 0 };
    const room = createRoom({
      code: "BCDF",
      hostToken: HOST_TOKEN,
      games: [safety.game],
      seed: options.seed,
      now: START,
      newToken: () => `tok-${nextToken.seq++}`,
      sharedScreen,
    });
    if (sharedScreen) room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, START);
    const { contentKind: kind } = safety.game;
    const pack = { id: PACK_ID, name: "Safety pack", kind, rating: "family", language: "en" } as const;
    room.setPackCatalog([{ ...pack, itemCount: content.items.length }], START);

    const tokens = new Map<PlayerId, string>();
    const join = (index: number): PlayerId => {
      // Twelve characters, the longest a name may be, in letters that take three bytes each.
      const joined = room.handle({ kind: "anonymous" }, { t: "join", name: `${"漢".repeat(11)}${index}` }, START);
      const seat = seatOf(joined.reply);
      tokens.set(seat.playerId, seat.token);
      return seat.playerId;
    };
    const roster = Array.from({ length: players }, (_, index) => join(index));
    const vip: Caller = { kind: "player", playerId: roster[0] ?? "" };
    room.handle(vip, { t: "pick-game", gameId: safety.game.id }, START);
    room.handle(vip, { t: "set-room-options", ...options.options }, START);
    const started = room.handle(vip, { t: "start-game" }, START);
    room.beginGame(content, START);
    if (room.hostView(START).phase !== "in-game") throw new Error(`the game did not start: ${JSON.stringify(started.reply)}`);
    const lateId = players < 8 ? join(players) : null;
    const bots = createRng((options.seed ^ 0x9e3779b9) >>> 0).state();
    const saved = { safety, data: room.snapshot().data, clock: START, tokenSeq: nextToken.seq, bots, roster, lateId, tokens };
    return new Table(saved, { room, nextToken });
  }

  static load(saved: SavedTable): Table {
    return new Table(saved);
  }

  save(): SavedTable {
    return {
      safety: this.safety,
      data: this.room.snapshot().data,
      clock: this.clock,
      tokenSeq: this.nextToken.seq,
      bots: this.bots.state(),
      roster: [...this.roster],
      lateId: this.lateId,
      tokens: new Map(this.tokens),
    };
  }

  /** The room's clock, in epoch ms. */
  get clock(): number {
    return this.now;
  }

  private set clock(at: number) {
    this.now = at;
    this.shown = null;
  }

  /** Swaps the room for the one a deploy would bring back from storage. */
  restart(): void {
    this.shown = null;
    this.room = this.restored(this.room.snapshot().data);
  }

  private restored(data: string): RoomCore {
    return restoreRoom({ version: 1, data }, [this.safety.game], () => `tok-${this.nextToken.seq++}`);
  }

  // ---------- What the room says ----------

  get playing(): boolean {
    return this.tv().game !== null;
  }

  tv(): HostRoomView {
    this.shown ??= this.room.hostView(this.clock);
    return this.shown;
  }

  /** Whether the room is on a phase it opened to reactions: a reveal. */
  get revealing(): boolean {
    return this.tv().game?.canReact === true;
  }

  phone(playerId: PlayerId): PlayerRoomView {
    return this.room.playerView(playerId, this.clock);
  }

  /** The game on the shared stage, or null once it is over. */
  stage(): SafeView | null {
    const game = this.tv().game;
    return game === null ? null : safeViewSchema.parse(game.view);
  }

  phase(): string | null {
    return this.stage()?.phase ?? null;
  }

  deadline(): number | null {
    return this.tv().game?.deadline ?? null;
  }

  /** A player's own view of the game, or null for someone who is not in it. */
  view(playerId: PlayerId): SafeView | null {
    const view = this.phone(playerId).game?.view ?? null;
    return view === null ? null : safeViewSchema.parse(view);
  }

  /** What every screen in the room is showing, the late joiner's included. */
  frames(): Frame[] {
    const phones = this.lateId === null ? this.roster : [...this.roster, this.lateId];
    return [
      { viewer: TV, json: JSON.stringify(this.tv()) },
      ...phones.map((viewer) => ({ viewer, json: JSON.stringify(this.phone(viewer)) })),
    ];
  }

  result(): GameResultSummary | null {
    return this.tv().lastResult;
  }

  connected(): PlayerId[] {
    const here = new Set(this.tv().players.filter((player) => player.connected).map((player) => player.id));
    return this.roster.filter((id) => here.has(id));
  }

  get vipId(): PlayerId | null {
    return this.tv().vipId;
  }

  /** The running game's state, as saved. */
  state(): { phase: string } {
    return safeStateSchema.parse(JSON.parse(this.room.snapshot().data).game?.state);
  }

  /** The same moment with the game's state replaced. */
  withState(state: { phase: string }): Table {
    const saved = this.save();
    const persisted = JSON.parse(saved.data);
    persisted.game.state = state;
    return Table.load({ ...saved, data: JSON.stringify(persisted) });
  }

  // ---------- What phones do ----------

  /** Sends one frame the way a socket does. Null when the parser refuses it, as the Worker then does. */
  frame(caller: Caller, message: ClientMessage | { t: "game-action"; action: Json }): HandleResult | null {
    const parsed = parseClientMessage(JSON.stringify(message));
    if (parsed === null || parsed.t === "react") return null;
    return this.command(caller, parsed);
  }

  private command(caller: Caller, message: RoomCommand): HandleResult {
    this.shown = null;
    return this.room.handle(caller, message, this.clock);
  }

  /** Sends a player's action, and says whether it changed the room. */
  act(playerId: PlayerId, action: Json): boolean {
    const sent = this.frame({ kind: "player", playerId }, { t: "game-action", action });
    return sent?.changed === true;
  }

  drop(playerId: PlayerId): void {
    this.shown = null;
    this.room.setConnected(playerId, false, this.clock);
  }

  /** Every phone drops, and the TV goes off. */
  abandon(): void {
    for (const { id } of this.tv().players) this.drop(id);
    this.shown = null;
    this.room.setHostConnected(false, this.clock);
  }

  private tokenOf(playerId: PlayerId): string {
    const token = this.tokens.get(playerId);
    if (token === undefined) throw new Error(`no token for ${playerId}`);
    return token;
  }

  /** Comes back the way a phone does, by token. Returns the seat the room gave it. */
  rejoin(playerId: PlayerId): PlayerId {
    const token = this.tokenOf(playerId);
    return seatOf(this.command({ kind: "anonymous" }, { t: "join", name: "Back again", token }).reply).playerId;
  }

  /** Drops a player and brings them back by token, `awayFor` ms later. */
  blink(playerId: PlayerId, awayFor: number): Blink {
    const token = this.tokenOf(playerId);
    const seen = blink(this.room, { playerId, token }, this.clock, awayFor);
    this.clock += awayFor;
    return seen;
  }

  kick(playerId: PlayerId): HandleResult {
    this.roster = this.roster.filter((id) => id !== playerId);
    return this.command({ kind: "player", playerId: this.vipId ?? "" }, { t: "kick", playerId });
  }

  // ---------- Playing on ----------

  /** What this player's bot would send now, drawn from `rng`. */
  offer(playerId: PlayerId, rng: SeededRng = this.bots): Move["action"] | null {
    const view = this.view(playerId);
    return view === null ? null : this.safety.game.bot(view, rng);
  }

  /** The first bot at the table with something to do does it. Null when nobody has. */
  nextMove(ids: readonly PlayerId[] = this.connected()): Move | null {
    for (const playerId of ids) {
      const action = this.offer(playerId);
      if (action !== null) return { playerId, action };
    }
    return null;
  }

  /** Lets a moment pass, without reaching the deadline. */
  think(ms: number = THINK_MS): void {
    const next = this.room.nextDeadline();
    this.clock = Math.max(this.clock, next === null ? this.clock + ms : Math.min(this.clock + ms, next - 1));
  }

  /** Runs the clock to the next deadline. False when the room has none ahead of it. */
  wait(): boolean {
    const next = this.room.nextDeadline();
    if (next === null || next <= this.clock) return false;
    this.clock = next;
    this.room.tick(this.clock);
    return true;
  }

  /** One bot acts, or the clock runs when nobody has anything to do. Null when the room is stuck. */
  step(ids?: readonly PlayerId[]): Move | "wait" | null {
    const move = this.nextMove(ids);
    if (move === null) return this.wait() ? "wait" : null;
    this.think();
    this.act(move.playerId, move.action);
    return move;
  }
}
