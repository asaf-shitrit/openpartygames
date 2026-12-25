// Every screen a game preview covers, flattened into cases with stable ids. The fixtures
// themselves live in each game's preview.ts; this only indexes them, so the dev gallery and
// the layout suite walk exactly the same list.
//
// A case is a discriminated union on its surface, so a host screen carries a host room and a
// phone screen carries a player room by construction. The gallery then has nothing to check:
// a preview whose room disagrees with its surface is dropped here, where it can be tested,
// rather than guarded against in a component where it can never happen.
import type { HostRoomView, PlayerRoomView } from "@opg/protocol";
import type { PreviewStep } from "@opg/ui";
import { doodleBluffPreviews } from "@opg/game-doodle-bluff/preview";
import { imposterPreviews } from "@opg/game-imposter/preview";
import { mostLikelyToPreviews } from "@opg/game-most-likely-to/preview";
import { realOrNahPreviews } from "@opg/game-real-or-nah/preview";
import { sketchPhonePreviews } from "@opg/game-sketch-phone/preview";
import { LIVE_SCREENS } from "./live-screens";

export type Surface = "host" | "phone";

/** The shape every game's preview entries share. */
export interface PreviewEntry {
  label: string;
  surface: Surface;
  view: unknown;
  room: HostRoomView | PlayerRoomView;
  /** What the player does before the screen is shown, for state the view does not carry. */
  steps?: readonly PreviewStep[];
}

interface CaseBase {
  /** Stable id, and what /dev/screens takes as its `id` parameter. */
  id: string;
  gameId: string;
  label: string;
  view: unknown;
  steps: readonly PreviewStep[];
}

export interface HostCase extends CaseBase {
  kind: "game";
  surface: "host";
  room: HostRoomView;
}

export interface PhoneCase extends CaseBase {
  kind: "game";
  surface: "phone";
  room: PlayerRoomView;
}

/**
 * A screen owned by the app shell rather than a game: the join flow, the lobby, the TV
 * landing/credits/full-tonight pages, and so on. Its real component and fixture props live in
 * `dev/app-screens.tsx`, which only the (React) gallery imports — this file stays plain data so
 * `layout.spec.ts` can import it under Node with no React, no stylesheet and no asset in reach.
 */
export interface AppCase {
  kind: "app";
  id: string;
  gameId: "app";
  label: string;
  surface: Surface;
  /** Looked up in `dev/app-screens.tsx`'s registry. */
  appId: string;
  steps?: readonly PreviewStep[];
}

export type ScreenCase = HostCase | PhoneCase | AppCase;

/** What a screen's game needs to render it: everything timed, and the no-TV stage. */
export interface ScreenTiming {
  deadline: number | null;
  timerStartedAt: number | null;
  /** The host view a no-TV phone stages, or null in a room with a shared screen. */
  stage: unknown;
  /** Where to freeze the clock: the phase start, or the room's own clock when nothing is timed. */
  anchor: number;
}

export function timingOf(room: HostRoomView | PlayerRoomView): ScreenTiming {
  const game = room.game;
  if (game === null) {
    return { deadline: null, timerStartedAt: null, stage: null, anchor: room.serverNow };
  }
  return {
    deadline: game.deadline,
    timerStartedAt: game.timerStartedAt,
    stage: game.stage,
    // A phase with no deadline has no timer start either, so the room's own clock is the anchor.
    anchor: game.timerStartedAt ?? room.serverNow,
  };
}

function caseOf(gameId: string, preview: PreviewEntry, index: number): ScreenCase | null {
  const base = {
    id: `${gameId}/${index}`,
    gameId,
    label: preview.label,
    view: preview.view,
    steps: preview.steps ?? [],
  };
  if (preview.surface === "host" && preview.room.role === "host") {
    return { ...base, kind: "game", surface: "host", room: preview.room };
  }
  if (preview.surface === "phone" && preview.room.role === "player") {
    return { ...base, kind: "game", surface: "phone", room: preview.room };
  }
  return null;
}

/** One case per preview, keeping each preview's index so ids stay stable as a game grows. */
export function casesFor(gameId: string, previews: readonly PreviewEntry[]): ScreenCase[] {
  const cases: ScreenCase[] = [];
  for (const [index, preview] of previews.entries()) {
    const screen = caseOf(gameId, preview, index);
    if (screen !== null) cases.push(screen);
  }
  return cases;
}

const SOURCES: Array<[string, readonly PreviewEntry[]]> = [
  ["imposter", imposterPreviews],
  ["real-or-nah", realOrNahPreviews],
  ["most-likely-to", mostLikelyToPreviews],
  ["doodle-bluff", doodleBluffPreviews],
  ["sketch-phone", sketchPhonePreviews],
];

interface AppScreenSpec {
  /** Looked up in `dev/app-screens.tsx`'s registry — kept in step with it by a unit test. */
  appId: string;
  label: string;
  surface: Surface;
  /** As on a game's `PreviewEntry`. */
  steps?: readonly PreviewStep[];
}

/**
 * Every screen the app shell owns, rather than a game: the join flow, the avatar picker, the
 * lobby and its VIP controls, results, reconnecting/kicked, and the TV shell (landing, lobby,
 * game picker, final scores, full-tonight, credits, privacy, reconnecting overlay). None of these were
 * ever reached by the layout suite before — a preview fixture only ever covered a game's own
 * Host/Phone screens — so this is where that gap closes.
 */
const APP_SCREENS: readonly AppScreenSpec[] = [
  { appId: "join", label: "Phone: join a room", surface: "phone" },
  {
    appId: "join-worst",
    label: "Phone: join, worst case (room-full error, name at NAME_MAX_LENGTH)",
    surface: "phone",
  },
  {
    appId: "join-not-found",
    label: "Phone: join, room not found (error plus the sounds-alike hint)",
    surface: "phone",
  },
  { appId: "avatar-picker", label: "Phone: avatar picker", surface: "phone" },
  {
    appId: "avatar-picker-worst",
    label: "Phone: avatar picker, worst case (8 players, long names, most avatars taken)",
    surface: "phone",
  },
  { appId: "lobby", label: "Phone: lobby, shared screen", surface: "phone" },
  {
    appId: "lobby-worst",
    label: "Phone: lobby, worst case (no shared screen, 8 long names)",
    surface: "phone",
  },
  { appId: "vip-controls", label: "Phone: VIP controls", surface: "phone" },
  {
    appId: "vip-controls-worst",
    label: "Phone: VIP controls, worst case (8 long names, every pack, an error)",
    surface: "phone",
  },
  {
    appId: "vip-controls-screen-not-open",
    label: "Phone: VIP controls, shared screen on but not open yet (8 long names)",
    surface: "phone",
  },
  { appId: "results", label: "Phone: results, crown with awards", surface: "phone" },
  {
    appId: "results-worst",
    label: "Phone: results, worst case (8 long names, 3 awards, a tie)",
    surface: "phone",
  },
  {
    appId: "results-worst-no-tv",
    label: "Phone: results, worst case with no TV (standings on the phone, 3 awards, a tie)",
    surface: "phone",
  },
  {
    appId: "results-vip-no-tv",
    label: "Phone: results as the VIP with no TV (standings plus the next-round bar)",
    surface: "phone",
  },
  {
    appId: "results-early-end-no-tv",
    label:
      "Phone: results, VIP ended it early with no TV (0 points, 8 long names, no crown)",
    surface: "phone",
  },
  { appId: "reconnecting", label: "Phone: reconnecting", surface: "phone" },
  { appId: "kicked", label: "Phone: kicked from the room", surface: "phone" },
  {
    appId: "kicked-worst",
    label: "Phone: kicked, worst case (kicker name at NAME_MAX_LENGTH)",
    surface: "phone",
  },
  {
    appId: "starting",
    label: "Phone: the game is starting (longest game name)",
    surface: "phone",
  },
  {
    appId: "lobby-away",
    label: "Phone: lobby with three phones away (8 long names)",
    surface: "phone",
  },
  {
    appId: "waiting-away",
    label: "Phone: waiting with three phones away (8 long names)",
    surface: "phone",
  },
  { appId: "waiting", label: "Phone: waiting for the next game", surface: "phone" },
  {
    appId: "waiting-worst",
    label: "Phone: waiting, worst case (8 long names)",
    surface: "phone",
  },
  {
    appId: "waiting-vip",
    label: "Phone: waiting as the VIP, worst case (8 long names)",
    surface: "phone",
  },
  {
    appId: "waiting-vip-live",
    label: "Phone: waiting as the VIP on a live reveal",
    surface: "phone",
  },
  { appId: "landing", label: "Phone: landing", surface: "phone" },
  { appId: "tv-landing", label: "TV: landing", surface: "host" },
  { appId: "tv-full-tonight", label: "TV: room limit reached tonight", surface: "host" },
  { appId: "tv-lobby", label: "TV: lobby", surface: "host" },
  {
    appId: "tv-lobby-worst",
    label: "TV: lobby, worst case (8 long names)",
    surface: "host",
  },
  { appId: "tv-lobby-empty", label: "TV: lobby, nobody has joined yet", surface: "host" },
  {
    appId: "tv-lobby-alone",
    label: "TV: lobby, only the VIP so far",
    surface: "host",
  },
  {
    appId: "tv-lobby-short",
    label: "TV: lobby, one phone short of a game",
    surface: "host",
  },
  { appId: "tv-game-picker", label: "TV: game picker", surface: "host" },
  {
    appId: "tv-final-scores",
    label: "TV: final scores, crown with awards",
    surface: "host",
  },
  {
    appId: "tv-final-scores-worst",
    label: "TV: final scores, worst case (8 long names, 3 awards, a tie)",
    surface: "host",
  },
  {
    appId: "tv-final-scores-sketch-phone",
    label: "TV: final scores, Sketch Phone awards",
    surface: "host",
  },
  {
    appId: "tv-final-scores-ranks",
    label: "TV: final scores, 3rd and 2nd place revealed (8 long names, 3 awards)",
    surface: "host",
  },
  {
    appId: "tv-final-scores-all-tied",
    label: "TV: final scores, all 8 long names tie for the crown and every award",
    surface: "host",
  },
  {
    appId: "tv-final-scores-all-tied-crown",
    label: "TV: final scores, crown beat, all 8 long names share the crown",
    surface: "host",
  },
  { appId: "tv-credits", label: "TV: credits", surface: "host" },
  { appId: "credits", label: "Phone: credits", surface: "phone" },
  { appId: "tv-privacy", label: "TV: privacy", surface: "host" },
  { appId: "privacy", label: "Phone: privacy", surface: "phone" },
  { appId: "tv-reconnecting", label: "TV: reconnecting overlay", surface: "host" },
  { appId: "keepsake-states", label: "Phone: every state of a save button", surface: "phone" },
  {
    appId: "vip-controls-quick-relaxed",
    label: "Phone: VIP controls, quick and relaxed with a game that has no quick version",
    surface: "phone",
  },
  { appId: "reveal-next", label: "Phone (no-TV): the VIP's Next under a reveal", surface: "phone" },
  {
    appId: "reveal-next-worst",
    label: "Phone (no-TV): the VIP's Next, worst case (8 long names, longest prompt)",
    surface: "phone",
  },
  {
    appId: "tv-final-scores-doodle-bluff",
    label: "TV: final scores, Doodle Bluff awards",
    surface: "host",
  },
  { appId: "join-typed", label: "Phone: join, code and name typed", surface: "phone" },
  {
    appId: "avatar-picker-taken",
    label: "Phone: avatar picker, two doodles taken",
    surface: "phone",
  },
  {
    appId: "lobby-no-tv",
    label: "Phone: lobby, no shared screen and a TV game picked",
    surface: "phone",
  },
  {
    appId: "vip-controls-no-tv",
    label: "Phone: VIP controls, no shared screen",
    surface: "phone",
  },
  {
    appId: "vip-controls-no-tv-blocked",
    label: "Phone: VIP controls, no shared screen and a TV game picked",
    surface: "phone",
  },
  {
    appId: "tv-game-picker-no-content",
    label: "TV: game picker, games with nothing in this language",
    surface: "host",
  },
  {
    appId: "tv-final-scores-long-winner",
    label: "TV: final scores, the longest name wins (8 long names, shared awards)",
    surface: "host",
  },
  {
    appId: "vip-controls-too-many",
    label: "Phone: VIP controls, more players than the game seats (8 long names)",
    surface: "phone",
  },
  {
    appId: "vip-controls-few-prompts",
    label: "Phone: VIP controls, too few prompts for this many players (8 long names)",
    surface: "phone",
  },
  {
    appId: "tv-final-scores-early-end",
    label: "TV: final scores, ended early (8 long names)",
    surface: "host",
  },
  {
    appId: "results-game-removed",
    label: "Phone: results, the game was taken down (waiting on a long-named VIP)",
    surface: "phone",
  },
  {
    appId: "results-game-removed-vip",
    label: "Phone: results as the VIP, the game was taken down",
    surface: "phone",
  },
  {
    appId: "tv-final-scores-game-removed",
    label: "TV: final scores, the game was taken down",
    surface: "host",
  },
  // Made-up games at the most each small card size holds (screens/card-density.ts), so a game
  // that would outgrow the stage fails here before it ships.
  { appId: "tv-landing-6", label: "TV: landing, 6 games", surface: "host" },
  { appId: "tv-landing-10", label: "TV: landing, 10 games", surface: "host" },
  { appId: "tv-game-picker-6", label: "TV: game picker, 6 games", surface: "host" },
  { appId: "tv-game-picker-10", label: "TV: game picker, 10 games", surface: "host" },
  ...LIVE_SCREENS,
];

function appCases(specs: readonly AppScreenSpec[]): AppCase[] {
  return specs.map((spec, index) => ({
    kind: "app",
    id: `app/${index}`,
    gameId: "app",
    label: spec.label,
    surface: spec.surface,
    appId: spec.appId,
    steps: spec.steps,
  }));
}

/** Every game preview, plus every app-shell screen, in registry order. */
export const SCREENS: ScreenCase[] = [
  ...SOURCES.flatMap(([gameId, previews]) => casesFor(gameId, previews)),
  ...appCases(APP_SCREENS),
];

export function screenById(id: string): ScreenCase | null {
  return SCREENS.find((screen) => screen.id === id) ?? null;
}

/** The `id` parameter of a /dev/screens query string, or null when it carries none. */
export function screenIdFromSearch(search: string): string | null {
  return new URLSearchParams(search).get("id");
}
