// Game SDK clock contract and the GameUi type used by the web app registry.
import type { ComponentType } from "react";
import type { Award, HostRoomView, PlayerRoomView } from "@opg/protocol";
import type { Dictionary } from "@opg/i18n";

export interface ServerClock {
  /** Current server-style epoch ms, corrected for client clock skew. */
  now(): number;
}

export interface WatchProps<HostView> {
  view: HostView;
  room: PlayerRoomView;
  deadline: number | null;
  /** Epoch ms the current `deadline` was set, or null when nothing is timed. */
  timerStartedAt: number | null;
  clock: ServerClock;
}

export interface GameUi<
  HostView = unknown,
  PlayerView = unknown,
  Action = unknown,
> {
  Host: ComponentType<{
    view: HostView;
    room: HostRoomView;
    deadline: number | null;
    /** Epoch ms the current `deadline` was set, or null when nothing is timed. */
    timerStartedAt: number | null;
    clock: ServerClock;
  }>;
  Phone: ComponentType<{
    view: PlayerView;
    room: PlayerRoomView;
    deadline: number | null;
    /** Epoch ms the current `deadline` was set, or null when nothing is timed. */
    timerStartedAt: number | null;
    clock: ServerClock;
    send: (action: Action) => void;
    /** The host view in a no-TV room, or null in a room with a shared screen. */
    stage: HostView | null;
  }>;
  /**
   * The stage at phone size, for someone who joined mid-game: the host view and nothing else,
   * since they have no view of their own. Shown only while the game's `canReact` says so, so it
   * need only cover those phases. It fills the waiting screen's column; the header around it
   * already names the game. Without one, they see the plain waiting screen and the reactions.
   */
  Watch?: ComponentType<WatchProps<HostView>>;
  /**
   * Turns a game-defined award id into words, in the reader's language. Returns null for an
   * id the game does not know. Takes the dictionary rather than reading context itself: the
   * finale calls this while building a list, not from inside a component of its own.
   */
  awardCopy?: (
    award: Award,
    t: Dictionary,
  ) => { title: string; detail: string } | null;
}

/**
 * A timed moment `/dev/moments` replays on its scrubbable clock. Each game's `preview.ts`
 * exports a list of these beside its previews, naming previews by their `label`.
 */
export interface PreviewMoment {
  /** The label of the host preview the TV shows. */
  host: string;
  /** Short picker copy: "caught", "tie", "gallery"… */
  chip: string;
  /** The moment's own phase length, in ms. */
  durationMs: number;
  /** Labels of the shared-screen phone previews shown beside the TV. */
  phones: readonly string[];
  /** Labels of the no-TV phone previews, each staged with the host preview's view. */
  noTvPhones: readonly string[];
}

/**
 * One thing a player does on a screen before a preview is shown, for a state that lives in the
 * component rather than in the view: a picked row, a typed answer, a flipped card.
 * `/dev/screens` plays a preview's steps in order, then says the screen is ready.
 *
 * `press` and `into` are CSS selectors, not words, so a step works in every language. `text`
 * narrows `press` to the first match containing it; use it for content that is not translated,
 * such as a player's name. `into` defaults to the screen's first text field.
 */
export type PreviewStep =
  | { press: string; text?: string }
  | { type: string; into?: string };
