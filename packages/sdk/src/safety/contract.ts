// What a game tells the shared safety suite about itself. Everything else the suite needs it
// learns by playing the game through the real room with the game's own bots.
import type { PlayerId } from "@opg/protocol";
import type { z } from "zod";
import type { GameContent, GameDefinition, Rng } from "../types";

/** What the suite reads off every view a room sends, the TV's and the phones'. */
export interface SafeView {
  phase: string;
  /** Everyone's score so far, as this screen shows it. */
  totals: Record<PlayerId, number>;
}

/** When an action's content may reach a screen other than its sender's. */
export type ActionSecrecy<PlayerView> =
  /** At once: it holds no secret, or it ends its own phase and the next one shows it. */
  | "open"
  | SecretAction<PlayerView>;

export interface SecretAction<PlayerView> {
  /** The phases that show it to the room. In any other phase no other screen may change with it. */
  shownIn: readonly string[];
  /** True for the one phone the game hands it to early, such as the next player in a chain. */
  handedTo?(view: PlayerView, senderId: PlayerId): boolean;
}

/** Something `setup` dealt, or the rules built, that somebody at the table must not see. */
export interface DealtSecret<State> {
  /** The same state with this secret changed, or null when nothing about it is secret right now. */
  change(state: State): State | null;
  /** Who may see it anyway, asked of the unchanged state. Leave it out when nobody may. */
  knownBy?(state: State): readonly PlayerId[];
}

export interface GameSafety<
  State extends { phase: string },
  Action extends z.core.util.JSONType & { type: string },
  HostView extends SafeView,
  PlayerView extends SafeView,
  C extends GameContent,
> {
  game: GameDefinition<State, Action, HostView, PlayerView, C>;
  /** Every phase. The suite fails when its bots cannot reach one, so none goes untested. */
  phases: readonly State["phase"][];
  /** What the web app parses each view with. A view that fails is a screen the player cannot see. */
  screens: { host: z.ZodType<HostView>; player: z.ZodType<PlayerView> };
  /** Every action, and when its content may show. A new action does not compile without an entry. */
  actions: { [T in Action["type"]]: ActionSecrecy<PlayerView> };
  /** Every secret the game deals, named as it should read in a failure. */
  dealt: Record<string, DealtSecret<State>>;
  /** The points this phone shows for the reveal on stage; null when it shows none. */
  points(view: PlayerView): number | null;
  /**
   * Phases that run their whole time for a player who dropped. Every other phase left waiting on
   * nobody but a missing player has to end within the grace (`pullInDeadline`).
   */
  waitsInFull?: readonly State["phase"][];
  /**
   * A bot that sends as much as the rules accept, for the size rule. Only a game whose players
   * send more than a line of text needs one; the others are measured with their own bot.
   */
  heaviest?(view: PlayerView, rng: Rng): Action | null;
  /**
   * What a player can send that the bot never does, such as an undo, or null when there is no such
   * move now. The suite mixes these into the bots' games and fails while any action goes unplayed.
   */
  rarely?(view: PlayerView, rng: Rng, isVip: boolean): Action | null;
  /**
   * Fields of the state the game deals at random that anyone may know early, as a failure names
   * them (`replayOrder.*`). Any other it deals and the TV does not show yet has to be in `dealt`.
   */
  harmless?: readonly string[];
}

/** An action as it travels: JSON with a type. */
export type WireAction = { [key: string]: z.core.util.JSONType } & { type: string };

/** A game's entry with its type parameters erased, as `AnyGame` is for a game. */
export type AnyGameSafety = GameSafety<{ phase: string }, WireAction, SafeView, SafeView, GameContent>;
