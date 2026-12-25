// The real components and fixture props behind every AppCase in screens.ts — a React module,
// unlike screens.ts, which layout.spec.ts imports directly under Node. Only ScreenGallery.tsx
// (and this file's own test) import this.
import type { JSX } from "react";
import type {
  AvatarId,
  GameSummary,
  PackSummary,
  PlayerRoomView,
} from "@opg/protocol";
import { NAME_MAX_LENGTH } from "@opg/protocol";
import { useLocale } from "@opg/i18n";
import { Button, KeepsakeLabel, Marker, PhoneScreen } from "@opg/ui";
import type { KeepsakeStatus, ServerClock } from "@opg/ui";
import { gameUiFor, LANDING_GAMES } from "../games";
import { withLocalizedGames } from "../screens/localize-games";
import {
  makeGame,
  makeHostView,
  makePack,
  makePlayer,
  makeEndedEarlyResult,
  makeRemovedGameResult,
  makePlayerView,
  makeResultWithAwards,
  makeTiedResult,
} from "../screens/fixtures/room";
import { PhoneAvatarPicker } from "../screens/PhoneAvatarPicker";
import { PhoneJoin } from "../screens/PhoneJoin";
import { PhoneKicked } from "../screens/PhoneKicked";
import { PhoneLanding } from "../screens/PhoneLanding";
import { PhoneLobby } from "../screens/PhoneLobby";
import { PhoneReconnecting } from "../screens/PhoneReconnecting";
import { PhoneNextRoundBar } from "../screens/PhoneNextRoundBar";
import { PhoneResults } from "../screens/PhoneResults";
import { PhoneStarting } from "../screens/PhoneStarting";
import { PhoneVipControls } from "../screens/PhoneVipControls";
import { PhoneWaiting } from "../screens/PhoneWaiting";
import { VipGameBar } from "../screens/VipGameBar";
import { PhonePrivacy, Privacy } from "../screens/Privacy";
import { RevealNextFrame } from "../screens/RevealNextFrame";
import { PhoneCredits, TvCredits } from "../screens/TvCredits";
import { TvFinalScores } from "../screens/TvFinalScores";
import { TvFullTonight } from "../screens/TvFullTonight";
import { TvGamePicker } from "../screens/TvGamePicker";
import { TvLanding } from "../screens/TvLanding";
import { TvLobby } from "../screens/TvLobby";
import { TvReconnecting } from "../screens/TvReconnecting";
import { SCREENS, timingOf } from "./screens";
import { GalleryReactions, LiveScreen } from "./LiveScreen";
import { landingGamesUpTo, roomGamesUpTo } from "./made-up-games";
import { LIVE_SCREENS } from "./live-screens";

const SERVER_NOW = 1_700_000_000_000;

/** No-op handlers: the gallery renders screens; nothing it does reaches a room. */
function ignore(): void {
  // Intentionally empty — see above.
}

/**
 * Eight players, the room ceiling, each named at NAME_MAX_LENGTH (12 characters). Most are one
 * unbroken word, the widest letters there are and a real Hebrew name among them: a name with a
 * space wraps at the space and never shows a box too narrow for one word (issue #196). The
 * widest sits fourth, the end of the TV lobby's first row, so a name that spills out of its tile
 * crosses the screen edge — right in English, left in Hebrew — where the layout suite sees it.
 */
const STRESS_NAMES = [
  "WWWWWWWWWWWW",
  "אלכסנדרהגדול",
  "ZZZZ ZZZZZZZ",
  "MMMMMMMMMMMM",
  "Wilhelmina E",
  "Bartholomews",
  "חיים-יוסף כה",
  "Maximilianus",
];

const STRESS_AVATARS: AvatarId[] = [
  "star",
  "toast",
  "drop",
  "cloud",
  "cat",
  "mushroom",
  "ghost",
  "robot",
];

function stressPlayers(
  vipIndex = 0,
  waiting: (index: number) => boolean = () => false,
  away: (index: number) => boolean = () => false,
): ReturnType<typeof makePlayer>[] {
  return STRESS_NAMES.map((name, index) =>
    makePlayer({
      id: `stress-${index}`,
      name,
      avatar: STRESS_AVATARS[index] ?? "star",
      crowns: index % 3,
      isVip: index === vipIndex,
      waitingForNextGame: waiting(index),
      // Defaults to connected. A roster with away players is taller than one without — each
      // away row carries an extra badge — so it needs its own fixture rather than being
      // assumed to fit because the all-present version does.
      connected: !away(index),
    }),
  );
}

// `LandingGame` (games.tsx) carries no `noTv`: it's the landing page's static blurb/icon metadata,
// from before a room exists. Without it, `makeGame`'s `noTv: false` default made every game in every
// fixture look TV-only, so "no shared screen" always showed every game blocked. Written out rather
// than read from the games' rules, because every page the layout suite opens would load those rules
// too. `screens.test.ts` fails when `ALL_GAMES` and the rules disagree.
const NO_TV_GAME_IDS = new Set(["imposter", "most-likely-to", "sketch-phone", "doodle-bluff"]);

/** Every game the landing page shows, as the room-view shape the lobby/picker expect. */
export const ALL_GAMES: GameSummary[] = LANDING_GAMES.map((game) =>
  makeGame({
    id: game.id,
    name: game.name,
    blurb: game.blurb,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    minutes: game.minutes,
    noTv: NO_TV_GAME_IDS.has(game.id),
    // The one game whose rounds follow its players, so it has no quick version.
    hasQuick: game.id !== "sketch-phone",
  }),
);

/**
 * The games as a room view carries them, in the UI language. The Worker sends English for both
 * name and blurb and the app localizes them on the way in (see `withLocalizedGames`), so a
 * fixture that draws either has to do the same or the gallery measures the wrong words — and the
 * layout suite would never see the Hebrew ones.
 */
function useLocalizedGames(): GameSummary[] {
  const { t } = useLocale();
  return withLocalizedGames(t, { games: ALL_GAMES }).games;
}

const MANY_PACKS: PackSummary[] = [
  makePack({ id: "animals", name: "Animals", rating: "family", enabled: true, itemCount: 12 }),
  makePack({ id: "food-and-drink", name: "Food & Drink", rating: "family", enabled: true, itemCount: 20 }),
  makePack({ id: "movies-and-tv", name: "Movies & TV", rating: "teen", enabled: false, itemCount: 15 }),
  makePack({ id: "after-dark", name: "After Dark", rating: "adult", enabled: false, itemCount: 8 }),
];

/** As many packs as any game ships in one language (Imposter's six), with its longest pack name. */
const MOST_PACKS: PackSummary[] = [
  ...MANY_PACKS,
  makePack({ id: "nature-and-weather", name: "Nature and weather", rating: "family", enabled: true, itemCount: 20 }),
  makePack({ id: "around-the-house", name: "Around the house", rating: "family", enabled: true, itemCount: 20 }),
];

function clockAt(now: number): ServerClock {
  return { now: () => now };
}

// ---------- phone: join ----------

function JoinScreen() {
  return <PhoneJoin onJoin={ignore} />;
}

function JoinWorstScreen() {
  return (
    <PhoneJoin
      initialCode="BKTZ"
      initialName={"Wilhelmina".slice(0, NAME_MAX_LENGTH)}
      error="This room is full for tonight. Try again tomorrow."
      onJoin={ignore}
    />
  );
}

/**
 * The other join failure, and the taller one: a code that does not exist also carries the
 * sounds-alike hint, a second line of body text under the error.
 *
 * That hint went unmeasured for its whole life. It only renders for a not-found error, the
 * worst-case fixture above passes a room-full one, and until `PhoneJoin` grew `errorHint` the
 * branch could not be driven from outside the component at all — the copy came from an internal
 * async path a static fixture cannot reach. A sub-floor 15px font size lived on this line
 * undetected as a direct result. Pulled from the dictionary rather than retyped, so the fixture
 * cannot drift from the copy players actually see.
 */
function JoinNotFoundScreen() {
  const { t } = useLocale();
  return (
    <PhoneJoin
      initialCode="BKTZ"
      initialName={"Wilhelmina".slice(0, NAME_MAX_LENGTH)}
      error={t.join.errorMissing}
      errorHint={t.join.soundsAlikeHint}
      onJoin={ignore}
    />
  );
}

// ---------- phone: avatar picker ----------

function avatarPickerView(patch: Partial<PlayerRoomView> = {}): PlayerRoomView {
  return makePlayerView({
    players: [makePlayer({ id: "p1", name: "Priya", avatar: "drop" })],
    ...patch,
  });
}

function AvatarPickerScreen() {
  return <PhoneAvatarPicker view={avatarPickerView()} onPick={ignore} onDone={ignore} />;
}

function AvatarPickerWorstScreen() {
  const players = stressPlayers();
  return (
    <PhoneAvatarPicker
      view={avatarPickerView({ you: "stress-0", players })}
      onPick={ignore}
      onDone={ignore}
    />
  );
}

// ---------- phone: lobby ----------

function LobbyScreen() {
  const games = useLocalizedGames();
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop", isVip: true }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const view = makePlayerView({ you: "p2", players, games });
  return <PhoneLobby view={view} onChangeAvatar={ignore} onLeave={ignore} />;
}

function LobbyWorstScreen() {
  const games = useLocalizedGames();
  const players = stressPlayers();
  const view = makePlayerView({
    you: "stress-1",
    players,
    games,
    sharedScreen: false,
    // "real-or-nah" is not `noTv`, so picking it with no shared screen is exactly the blocked
    // case `SelectedGameSection` warns about: the old fixture picked "doodle-bluff" instead,
    // which *is* `noTv`, so `BlockedReason` and the escape line (naming every noTv alternative)
    // never rendered here despite the "no shared screen" label promising that state.
    selectedGameId: "real-or-nah",
  });
  return <PhoneLobby view={view} onChangeAvatar={ignore} onLeave={ignore} />;
}

// ---------- phone: VIP controls ----------

function VipControlsScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop", isVip: true }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const view = makePlayerView({
    you: "p1",
    players,
    games: ALL_GAMES,
    packs: MANY_PACKS,
  });
  return (
    <PhoneVipControls
      view={view}
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

function VipControlsWorstScreen() {
  const players = stressPlayers();
  const view = makePlayerView({
    you: "stress-0",
    players,
    games: ALL_GAMES,
    packs: MANY_PACKS,
    locked: true,
    sharedScreen: false,
    // "imposter" (the default `selectedGameId`) is `noTv`, so with no shared screen it is
    // never blocked — the "blocked" chip on the tile, the longer `gameNeedsSharedScreen`
    // disabled-start reason, and the `playOnTvLaptopAdds` hint (naming every blocked game)
    // never rendered here despite "no shared screen" being part of this fixture's label.
    // "real-or-nah" is not `noTv`, so it exercises all three.
    selectedGameId: "real-or-nah",
  });
  return (
    <PhoneVipControls
      view={view}
      error="Couldn't reach the room. Check your connection and try again."
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

/**
 * The VIP turned on a shared screen, but no host screen has opened the room yet: the toggle
 * says it is waiting, and Start stays disabled with `gameWaitsForSharedScreen`, because the
 * server would refuse a game whose stage has nowhere to show. Eight long names keep the start
 * footer and its longer reason under the same pressure as the worst case above.
 */
function VipControlsScreenNotOpenScreen() {
  const view = makePlayerView({
    you: "stress-0",
    players: stressPlayers(),
    games: ALL_GAMES,
    packs: MANY_PACKS,
    sharedScreen: true,
    hostConnected: false,
    selectedGameId: "real-or-nah",
  });
  return (
    <PhoneVipControls
      view={view}
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

/** Both house rules changed, with the picked game the one Quick cannot shorten: both hints show. */
function VipControlsQuickRelaxedScreen() {
  const view = makePlayerView({
    you: "stress-0",
    players: stressPlayers(),
    games: useLocalizedGames(),
    packs: MANY_PACKS,
    selectedGameId: "sketch-phone",
    options: { length: "quick", pace: "relaxed" },
  });
  return (
    <PhoneVipControls
      view={view}
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

/** Eight people and a game for four. No game ships that small yet, so this one is made up. */
function VipControlsTooManyScreen() {
  const { t } = useLocale();
  const view = makePlayerView({
    you: "stress-0",
    players: stressPlayers(),
    games: withLocalizedGames(t, { games: [makeGame({ maxPlayers: 4 })] }).games,
    packs: MANY_PACKS,
  });
  return (
    <PhoneVipControls
      view={view}
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

/** Back in the lobby after a start the room refused: the packs that are on ran short of prompts. */
function VipControlsFewPromptsScreen() {
  const { t } = useLocale();
  const view = makePlayerView({
    you: "stress-0",
    players: stressPlayers(),
    games: useLocalizedGames(),
    packs: [makePack({ id: "tiny", name: "Tiny doodles", itemCount: 5 })],
    selectedGameId: "doodle-bluff",
  });
  return (
    <PhoneVipControls
      view={view}
      error={t.common.errorNotEnoughPrompts}
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

// ---------- phone: the VIP's "Next" on a reveal ----------

/** One of Most Likely To's own previews as its VIP sees it once the reveal has landed. */
function RevealNext({ label }: { label: string }) {
  const screen = SCREENS.find((each) => each.gameId === "most-likely-to" && each.label === label);
  const Ui = gameUiFor("most-likely-to");
  if (screen?.kind !== "game" || screen.surface !== "phone" || Ui === null) {
    throw new Error(`no Most Likely To phone preview named ${label}`);
  }
  const timing = timingOf(screen.room);
  const clock = clockAt(timing.anchor);
  return (
    <>
      <RevealNextFrame nextAt={timing.anchor} clock={clock} settledBy="" onNext={ignore}>
        <Ui.Phone
          view={screen.view}
          room={screen.room}
          deadline={timing.deadline}
          timerStartedAt={timing.timerStartedAt}
          clock={clock}
          send={ignore}
          stage={timing.stage}
        />
      </RevealNextFrame>
      <GalleryReactions room={screen.room} />
    </>
  );
}

function RevealNextScreen() {
  return <RevealNext label="Phone (no-TV): Priya reveal settled" />;
}

function RevealNextWorstScreen() {
  return <RevealNext label="Phone (no-TV): worst case, final round, reveal (8 long names, longest prompt)" />;
}

// ---------- phone: results ----------

// The crown beat, live: awardCount 3 (2000 + 3*3000 = 11000) plus the 8000ms to "crown",
// caught within its live-entry grace window. Real state, worth measuring for the crown/confetti
// beat's own layout — but NOT the crowded case: the crown card is just a crown and one short
// headline (the a11y contrast collector reports exactly 1 element checked on this screen).
const CROWN_LIVE_ELAPSED_MS = 11_000 + 8_000 + 200;

// The settle beat, for the worst case: awardCount 3 puts crown-intro at
// 2000 + 3*3000 = 11000ms (see `finaleBeats`/`crownIntroAtMs`), and settle fires
// `settleAfterIntroMs` (11000ms) after that, so 22000ms after `finishedAt`. This is the most
// crowded thing `PhoneResults` ever draws: `SettledCard` holds your rank, your score, and
// `StickerRow`'s wrapping award pills all at once. No fixture ever reached it before — both
// results screens froze on the crown beat instead, which this file wrongly called the worst
// case. +200ms is slack past the exact boundary, not a live-entry grace window (settle has no
// "live" state to catch).
const SETTLE_ELAPSED_MS = 11_000 + 11_000 + 200;

function ResultsScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop" }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const view = makePlayerView({
    you: "p2",
    players,
    lastResult: makeResultWithAwards(),
  });
  return <PhoneResults view={view} clock={clockAt(SERVER_NOW + CROWN_LIVE_ELAPSED_MS)} />;
}

/** The heaviest result a room can produce, shared by the TV-mode and no-TV worst cases. */
function worstCaseResult() {
  return makeTiedResult({
    finishedAt: SERVER_NOW,
    // stress-0 and stress-1 genuinely tie for first (both 100); the rest are unique scores
    // below them, so `rankPlayers` still produces third/second beats ahead of the tie.
    scores: {
      "stress-0": 100,
      "stress-1": 100,
      "stress-2": 90,
      "stress-3": 80,
      "stress-4": 70,
      "stress-5": 60,
      "stress-6": 50,
      "stress-7": 40,
    },
    winnerIds: ["stress-0", "stress-1"],
    // All three land on "you" (stress-0), so `myAwards` actually returns them and StickerRow
    // renders and wraps three pills — assigning them to other players (as this fixture used to)
    // makes `myAwards` return `[]` and the row never renders at all.
    awards: [
      { id: "word-thief", playerIds: ["stress-0"], value: 4 },
      { id: "master-of-disguise", playerIds: ["stress-0"], value: 2 },
      { id: "sharpest-eye", playerIds: ["stress-0"], value: 5 },
    ],
  });
}

function ResultsWorstScreen() {
  const view = makePlayerView({
    players: stressPlayers(),
    you: "stress-0",
    lastResult: worstCaseResult(),
  });
  return <PhoneResults view={view} clock={clockAt(SERVER_NOW + SETTLE_ELAPSED_MS)} />;
}

/**
 * The same settled beat in a room with no TV, which is a strictly taller screen: with no shared
 * screen to carry the scoreboard, `PhoneResults` puts the full ranked table on the phone under
 * the reader's own card, plus the "waiting on the VIP" line. Eight names at NAME_MAX_LENGTH and
 * three award pills stack on top of that, so this — not the TV-mode worst case above — is the
 * tallest thing the results screen ever renders, and the one most likely to outgrow a phone.
 */
function ResultsWorstNoTvScreen() {
  const view = makePlayerView({
    you: "stress-0",
    // Somebody else is VIP, and `vipId` names a player who is really in the room. Both halves
    // matter: the waiting line only renders for a non-VIP, and it interpolates the VIP's name,
    // so leaving `vipId` at the base fixture's "p1" resolves to nothing and prints the
    // `someone` fallback — seven characters where the worst case is a name at the 12-character
    // limit, which is the whole reason this fixture exists.
    players: stressPlayers(1),
    vipId: "stress-1",
    lastResult: worstCaseResult(),
    sharedScreen: false,
  });
  return <PhoneResults view={view} clock={clockAt(SERVER_NOW + SETTLE_ELAPSED_MS)} />;
}

/**
 * The composition that actually ships to the VIP: the finale plus the bar that leaves it,
 * inside one column.
 *
 * Nothing measured this before, and a release blocker rode in on the gap — the bar was pinned
 * to the viewport, so it reserved no space and sat on top of the last standings row, which
 * hit-tested as the button rather than the row. Both halves matter here: `you` must be the VIP
 * (only the VIP is given a bar, and the VIP never sees the "waiting on…" line a non-VIP does),
 * and there must be no shared screen, because that is when the standings render on the phone
 * and the column is at its tallest.
 */
function ResultsVipNoTvScreen() {
  const view = makePlayerView({
    you: "stress-0",
    players: stressPlayers(),
    lastResult: worstCaseResult(),
    sharedScreen: false,
  });
  return (
    <PhoneResults
      view={view}
      clock={clockAt(SERVER_NOW + SETTLE_ELAPSED_MS)}
      footer={<PhoneNextRoundBar onNextRound={ignore} />}
    />
  );
}

/**
 * The VIP ended the game early, no TV: the worst case for a screen whose whole risk is looking
 * almost empty. Eight names at NAME_MAX_LENGTH, and the reader is the one who scored 0 — "0
 * points" needs the "ended early" headline and the standings underneath it to read as context
 * rather than a verdict. `winnerIds`/`awards` are set anyway, to prove the early-end branch
 * ignores them: no crown, no award ceremony for a game that did not finish.
 */
function ResultsEarlyEndNoTvScreen() {
  const players = stressPlayers(0);
  const result = makeEndedEarlyResult({
    finishedAt: SERVER_NOW,
    scores: {
      "stress-0": 40,
      "stress-1": 30,
      "stress-2": 25,
      "stress-3": 20,
      "stress-4": 15,
      "stress-5": 10,
      "stress-6": 5,
      "stress-7": 0,
    },
    winnerIds: ["stress-0"],
    awards: [{ id: "word-thief", playerIds: ["stress-0"], value: 4 }],
  });
  const view = makePlayerView({
    you: "stress-7",
    vipId: "stress-0",
    players,
    lastResult: result,
    sharedScreen: false,
  });
  return <PhoneResults view={view} clock={clockAt(SERVER_NOW)} />;
}

// ---------- phone: reconnecting / kicked / waiting / landing ----------

function ReconnectingScreen() {
  return <PhoneReconnecting name="Priya" avatar="drop" onReload={ignore} />;
}

function KickedScreen() {
  return <PhoneKicked name="the VIP" avatar="drop" />;
}

/** A real kicker's name can run to NAME_MAX_LENGTH; "the VIP" (7 characters) never stressed it. */
function KickedWorstScreen() {
  return (
    <PhoneKicked name={"Wilhelmina A".slice(0, NAME_MAX_LENGTH)} avatar="mushroom" />
  );
}

function WaitingScreen() {
  const view = makePlayerView({
    you: "p7",
    players: [
      ...PARTY,
      makePlayer({ id: "p7", name: "Ava", avatar: "ghost", waitingForNextGame: true }),
    ],
    games: ALL_GAMES,
    selectedGameId: "imposter",
    phase: "in-game",
    game: { id: "imposter", view: {}, stage: null, canReact: false, deadline: null, timerStartedAt: null },
  });
  return <PhoneWaiting view={view} clock={clockAt(SERVER_NOW)} />;
}

/**
 * The beat between the VIP tapping Start and the first round. Named for the longest game in the
 * registry, because the heading interpolates it and this screen does not scroll.
 */
function StartingScreen() {
  const view = makePlayerView({
    players: stressPlayers(),
    you: "stress-1",
    games: ALL_GAMES,
    selectedGameId: "most-likely-to",
    phase: "starting",
  });
  return <PhoneStarting view={view} />;
}

/** A full room where three phones have dropped: every away row grows by a badge. */
function LobbyAwayScreen() {
  const games = useLocalizedGames();
  const view = makePlayerView({
    players: stressPlayers(0, () => false, (index) => index % 3 === 2),
    you: "stress-1",
    games,
  });
  return <PhoneLobby view={view} onChangeAvatar={ignore} onLeave={ignore} />;
}

function WaitingAwayScreen() {
  const view = makePlayerView({
    you: "stress-1",
    players: stressPlayers(0, (index) => index === 1, (index) => index % 3 === 2),
    games: ALL_GAMES,
    selectedGameId: "doodle-bluff",
    phase: "in-game",
    game: { id: "doodle-bluff", view: {}, stage: null, canReact: false, deadline: null, timerStartedAt: null },
  });
  return <PhoneWaiting view={view} clock={clockAt(SERVER_NOW)} />;
}

/** All eight in the game, you too: what a phone with no screen for the running game falls back to. */
function WaitingWorstScreen() {
  const players = stressPlayers();
  const view = makePlayerView({
    you: "stress-1",
    players,
    games: ALL_GAMES,
    selectedGameId: "doodle-bluff",
    phase: "in-game",
    game: { id: "doodle-bluff", view: {}, stage: null, canReact: false, deadline: null, timerStartedAt: null },
  });
  return <PhoneWaiting view={view} clock={clockAt(SERVER_NOW)} />;
}

/** A mid-game joiner who inherited the VIP crown while everyone else is playing. */
function WaitingVipScreen() {
  const view = makePlayerView({
    you: "stress-1",
    vipId: "stress-1",
    players: stressPlayers(
      1,
      (index) => index === 1,
      (index) => index === 0 || index === 2,
    ),
    games: ALL_GAMES,
    selectedGameId: "imposter",
    phase: "in-game",
    game: { id: "imposter", view: null, stage: null, canReact: false, deadline: null, timerStartedAt: null },
  });
  return (
    <>
      <PhoneWaiting view={view} clock={clockAt(SERVER_NOW)} />
      <VipGameBar settledBy="imposter:in-game" onSkip={ignore} onEnd={ignore} />
    </>
  );
}

/** A waiting VIP watching a live reveal: reaction bar and VIP bar both below the stage. */
function WaitingVipLiveScreen() {
  const live = LIVE_SCREENS.find((spec) => spec.appId === "live-imposter");
  if (!live) throw new Error("missing live-imposter screen");
  return (
    <>
      <LiveScreen spec={live} />
      <VipGameBar settledBy="imposter:live" onSkip={ignore} onEnd={ignore} />
    </>
  );
}

function LandingScreen() {
  return <PhoneLanding />;
}

// ---------- TV shell ----------

function TvLandingScreen() {
  return <TvLanding />;
}

function TvFullTonightScreen() {
  return <TvFullTonight />;
}

function TvLobbyScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop", isVip: true }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const view = makeHostView({ players, games: ALL_GAMES });
  return <TvLobby view={view} />;
}

function TvLobbyEmptyScreen() {
  const view = makeHostView({ players: [], vipId: null, games: ALL_GAMES });
  return <TvLobby view={view} />;
}

function TvLobbyAloneScreen() {
  const players = [makePlayer({ id: "p1", name: "Priya", avatar: "drop", isVip: true })];
  const view = makeHostView({ players, vipId: "p1", games: ALL_GAMES });
  return <TvLobby view={view} />;
}

function TvLobbyShortScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop", isVip: true }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
  ];
  const view = makeHostView({ players, vipId: "p1", games: ALL_GAMES });
  return <TvLobby view={view} />;
}

function TvLobbyWorstScreen() {
  const players = stressPlayers();
  const view = makeHostView({ players, games: ALL_GAMES, selectedGameId: "doodle-bluff" });
  return <TvLobby view={view} />;
}

function TvGamePickerScreen() {
  const games = useLocalizedGames();
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop", isVip: true }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const view = makeHostView({ players, games, selectedGameId: "real-or-nah" });
  return <TvGamePicker view={view} />;
}

function TvFinalScoresScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop" }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const view = makeHostView({
    players,
    games: ALL_GAMES,
    lastResult: makeResultWithAwards(),
  });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 40_000)} />;
}

function TvFinalScoresWorstScreen() {
  const players = stressPlayers();
  const result = makeTiedResult({
    finishedAt: SERVER_NOW,
    // stress-0 and stress-1 genuinely tie for first (both 100), matching `winnerIds` below.
    // The old version gave them unique scores (100, 99, ...) while still calling it a tie:
    // `ScoresList`/`WinnerCard` derive their own "winners" from a shared top *rank*
    // (`ranked.filter((row) => row.rank === 1)`), not from `winnerIds`, so with unique scores
    // only stress-0 ever rendered as a winner there even though the crown headline (built from
    // `winnerIds`) said two people shared it.
    scores: {
      "stress-0": 100,
      "stress-1": 100,
      "stress-2": 90,
      "stress-3": 80,
      "stress-4": 70,
      "stress-5": 60,
      "stress-6": 50,
      "stress-7": 40,
    },
    winnerIds: ["stress-0", "stress-1"],
    awards: [
      { id: "word-thief", playerIds: ["stress-2"], value: 4 },
      { id: "master-of-disguise", playerIds: ["stress-3"], value: 2 },
      { id: "sharpest-eye", playerIds: ["stress-4"], value: 5 },
    ],
  });
  const view = makeHostView({ players, games: ALL_GAMES, lastResult: result });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 40_000)} />;
}

/**
 * The crown stage just before the crown: the 3rd and 2nd place reveals stacked under three
 * award cards, with long names. awardCount 3 puts crown-intro at 11000ms and "second" 5000ms
 * after it; +200ms lands inside its live window.
 */
function TvFinalScoresRanksScreen() {
  const result = makeResultWithAwards({
    finishedAt: SERVER_NOW,
    scores: Object.fromEntries(
      STRESS_NAMES.map((_, index) => [`stress-${index}`, 100 - index * 10]),
    ),
    winnerIds: ["stress-0"],
    awards: [
      { id: "word-thief", playerIds: ["stress-1"], value: 4 },
      { id: "master-of-disguise", playerIds: ["stress-2"], value: 2 },
      { id: "sharpest-eye", playerIds: ["stress-3"], value: 5 },
    ],
  });
  const view = makeHostView({ players: stressPlayers(), games: ALL_GAMES, lastResult: result });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 11_000 + 5_000 + 200)} />;
}

/**
 * Everyone scored the same, so all eight share the crown and every award: the longest headline
 * and the longest award rows the finale can draw (issue #197). Sketch Phone's driver ends games
 * exactly like this.
 */
function allTiedResult() {
  const everyone = STRESS_NAMES.map((_, index) => `stress-${index}`);
  return makeTiedResult({
    gameId: "sketch-phone",
    finishedAt: SERVER_NOW,
    scores: Object.fromEntries(everyone.map((id) => [id, 300])),
    winnerIds: everyone,
    awards: [
      { id: "favourite", playerIds: everyone, value: 3 },
      { id: "sharpest-pencil", playerIds: everyone, value: 2 },
      { id: "wordsmith", playerIds: everyone, value: 1 },
    ],
  });
}

function TvFinalScoresAllTiedScreen() {
  const view = makeHostView({
    players: stressPlayers(),
    games: ALL_GAMES,
    lastResult: allTiedResult(),
  });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 40_000)} />;
}

function TvFinalScoresAllTiedCrownScreen() {
  const view = makeHostView({
    players: stressPlayers(),
    games: ALL_GAMES,
    lastResult: allTiedResult(),
  });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + CROWN_LIVE_ELAPSED_MS)} />;
}

/** Sketch Phone's own awards, so its three names and every plural form of `people` render. */
function TvFinalScoresSketchPhoneScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop" }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const result = makeResultWithAwards({
    gameId: "sketch-phone",
    scores: { p1: 300, p2: 200, p3: 100 },
    winnerIds: ["p1"],
    awards: [
      { id: "favourite", playerIds: ["p1"], value: 3 },
      { id: "sharpest-pencil", playerIds: ["p2"], value: 2 },
      { id: "wordsmith", playerIds: ["p3"], value: 1 },
    ],
  });
  const view = makeHostView({ players, games: ALL_GAMES, lastResult: result });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 40_000)} />;
}

/** Doodle Bluff's own awards, the muse among them. */
function TvFinalScoresDoodleBluffScreen() {
  const players = [
    makePlayer({ id: "p1", name: "Priya", avatar: "drop" }),
    makePlayer({ id: "p2", name: "Sam", avatar: "star" }),
    makePlayer({ id: "p3", name: "Lee", avatar: "cat" }),
  ];
  const result = makeResultWithAwards({
    gameId: "doodle-bluff",
    scores: { p1: 6500, p2: 5000, p3: 4000 },
    winnerIds: ["p1"],
    awards: [
      { id: "pen-of-the-people", playerIds: ["p1"], value: 4 },
      { id: "master-forger", playerIds: ["p2"], value: 3 },
      { id: "muse", playerIds: ["p3"], value: 2 },
    ],
  });
  const view = makeHostView({ players, games: ALL_GAMES, lastResult: result });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 40_000)} />;
}

function TvCreditsScreen() {
  return <TvCredits />;
}

function PhoneCreditsScreen() {
  return <PhoneCredits />;
}

function TvPrivacyScreen() {
  return <Privacy />;
}

function PhonePrivacyScreen() {
  return <PhonePrivacy />;
}

function TvReconnectingScreen() {
  // The real app always shows this over the running host stage (HostApp.tsx), never alone —
  // mirror that here, both so the fixture isn't near-empty and so an overlap between the
  // overlay and what's behind it is something this screen can actually catch.
  return (
    <>
      <TvLobbyScreen />
      <TvReconnecting />
    </>
  );
}

// ---------- phone: saving a drawing as a picture ----------

const KEEPSAKE_STATES: readonly KeepsakeStatus[] = ["save", "saving", "done", "failed"];

/**
 * A save button only leaves "Save" after a tap, and a game's preview is never tapped, so its other
 * words are measured here: the same label, in each state it can reach.
 */
function KeepsakeStatesScreen() {
  const { t } = useLocale();
  return (
    <PhoneScreen>
      <Marker size={26} level={1}>{t.doodleBluff.tapToSave}</Marker>
      {KEEPSAKE_STATES.map((status) => (
        <Button key={status} fullWidth variant="secondary" onClick={ignore}>
          <KeepsakeLabel status={status} />
        </Button>
      ))}
    </PhoneScreen>
  );
}

// ---------- the states the artboards draw ----------

/** Six people, as the artboards have them; Maya is the VIP. */
const PARTY = [
  makePlayer({ id: "p1", name: "Maya", avatar: "blob", isVip: true }),
  makePlayer({ id: "p2", name: "Dov", avatar: "toast", crowns: 2 }),
  makePlayer({ id: "p3", name: "Priya", avatar: "drop", crowns: 1 }),
  makePlayer({ id: "p4", name: "Sam", avatar: "cloud" }),
  makePlayer({ id: "p5", name: "Noa", avatar: "star" }),
  makePlayer({ id: "p6", name: "Leo", avatar: "cat" }),
];

function JoinTypedScreen() {
  return <PhoneJoin initialCode="BKTZ" initialName="Priya" onJoin={ignore} />;
}

function AvatarPickerTakenScreen() {
  return (
    <PhoneAvatarPicker
      view={avatarPickerView({ you: "p3", players: PARTY.slice(0, 3) })}
      onPick={ignore}
      onDone={ignore}
    />
  );
}

function LobbyNoTvScreen() {
  const games = useLocalizedGames();
  const view = makePlayerView({
    you: "p3",
    players: PARTY,
    games,
    sharedScreen: false,
    selectedGameId: "real-or-nah",
  });
  return <PhoneLobby view={view} onChangeAvatar={ignore} onLeave={ignore} />;
}

function VipControlsNoTv({ selectedGameId }: { selectedGameId: string }) {
  const games = useLocalizedGames();
  const view = makePlayerView({
    you: "p1",
    players: PARTY,
    games,
    packs: MANY_PACKS.slice(0, 2),
    sharedScreen: false,
    selectedGameId,
  });
  return (
    <PhoneVipControls
      view={view}
      onPickGame={ignore}
      onSetPack={ignore}
      onSetLocked={ignore}
      onSetSharedScreen={ignore}
      onSetOptions={ignore}
      onKick={ignore}
      onStartGame={ignore}
    />
  );
}

function VipControlsNoTvScreen() {
  return <VipControlsNoTv selectedGameId="imposter" />;
}

function VipControlsNoTvBlockedScreen() {
  return <VipControlsNoTv selectedGameId="real-or-nah" />;
}

/** The tallest the picker's cards get: every game but the picked one carries the extra line. */
function TvGamePickerNoContentScreen() {
  const games = useLocalizedGames().map((game) =>
    Object.assign({}, game, { hasContentInLanguage: game.id === "most-likely-to" }),
  );
  const view = makeHostView({
    players: stressPlayers(),
    games,
    packs: MANY_PACKS,
    selectedGameId: "most-likely-to",
  });
  return <TvGamePicker view={view} />;
}

/**
 * The landing page at a count the registry has not reached: `count` is the most games a card
 * size holds, so the next game cannot outgrow the stage without this failing first.
 */
function TvLandingWith({ count }: { count: number }) {
  const { locale } = useLocale();
  return <TvLanding games={landingGamesUpTo(count, locale, LANDING_GAMES)} />;
}

/**
 * The picker at a count the registry has not reached. Every other game has nothing in the room's
 * language, so both kinds of card are measured, beside a full pack list and the longest VIP name.
 */
function TvGamePickerWith({ count }: { count: number }) {
  const { locale } = useLocale();
  const games = roomGamesUpTo(count, locale, useLocalizedGames()).map((game, index) =>
    Object.assign({}, game, { hasContentInLanguage: index % 2 === 0 }),
  );
  const view = makeHostView({
    players: stressPlayers(),
    games,
    packs: MOST_PACKS,
    selectedGameId: "made-up-soundtrack",
  });
  return <TvGamePicker view={view} />;
}

/** One winner with the widest name there is, over the deepest award strip two names can make. */
function TvFinalScoresLongWinnerScreen() {
  const result = makeResultWithAwards({
    finishedAt: SERVER_NOW,
    scores: Object.fromEntries(
      STRESS_NAMES.map((_, index) => [`stress-${index}`, 12_500 - index * 500]),
    ),
    winnerIds: ["stress-0"],
    awards: [
      { id: "word-thief", playerIds: ["stress-0", "stress-3"], value: 4 },
      { id: "master-of-disguise", playerIds: ["stress-0", "stress-3"], value: 2 },
      { id: "sharpest-eye", playerIds: ["stress-0", "stress-3"], value: 5 },
    ],
  });
  const view = makeHostView({ players: stressPlayers(), games: ALL_GAMES, lastResult: result });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW + 40_000)} />;
}

function TvFinalScoresEarlyEndScreen() {
  const result = makeEndedEarlyResult({
    finishedAt: SERVER_NOW,
    scores: Object.fromEntries(
      STRESS_NAMES.map((_, index) => [`stress-${index}`, 4000 - index * 500]),
    ),
  });
  const view = makeHostView({ players: stressPlayers(), games: ALL_GAMES, lastResult: result });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW)} />;
}

/** The VIP is who has the bar under the notice, so this phone is the fullest one. */
function ResultsGameRemovedVipScreen() {
  const view = makePlayerView({
    you: "stress-0",
    players: stressPlayers(),
    lastResult: makeRemovedGameResult(),
  });
  return (
    <PhoneResults
      view={view}
      clock={clockAt(SERVER_NOW)}
      footer={<PhoneNextRoundBar onNextRound={ignore} />}
    />
  );
}

/** Everyone else waits on the VIP, whose name here is as long as a name can be. */
function ResultsGameRemovedScreen() {
  const view = makePlayerView({
    you: "stress-7",
    vipId: "stress-0",
    players: stressPlayers(),
    lastResult: makeRemovedGameResult(),
  });
  return <PhoneResults view={view} clock={clockAt(SERVER_NOW)} />;
}

function TvFinalScoresGameRemovedScreen() {
  const view = makeHostView({
    players: stressPlayers(),
    vipId: "stress-0",
    games: ALL_GAMES,
    lastResult: makeRemovedGameResult(),
  });
  return <TvFinalScores view={view} clock={clockAt(SERVER_NOW)} />;
}

/** Every AppCase's `appId`, mapped to the component and fixture props it renders. */
const APP_SCREEN_COMPONENTS = {
  join: JoinScreen,
  "join-worst": JoinWorstScreen,
  "join-not-found": JoinNotFoundScreen,
  "avatar-picker": AvatarPickerScreen,
  "avatar-picker-worst": AvatarPickerWorstScreen,
  lobby: LobbyScreen,
  "lobby-worst": LobbyWorstScreen,
  "vip-controls": VipControlsScreen,
  "vip-controls-worst": VipControlsWorstScreen,
  "vip-controls-screen-not-open": VipControlsScreenNotOpenScreen,
  "vip-controls-quick-relaxed": VipControlsQuickRelaxedScreen,
  "reveal-next": RevealNextScreen,
  "reveal-next-worst": RevealNextWorstScreen,
  results: ResultsScreen,
  "results-worst": ResultsWorstScreen,
  "results-worst-no-tv": ResultsWorstNoTvScreen,
  "results-vip-no-tv": ResultsVipNoTvScreen,
  "results-early-end-no-tv": ResultsEarlyEndNoTvScreen,
  reconnecting: ReconnectingScreen,
  kicked: KickedScreen,
  "kicked-worst": KickedWorstScreen,
  starting: StartingScreen,
  "lobby-away": LobbyAwayScreen,
  "waiting-away": WaitingAwayScreen,
  waiting: WaitingScreen,
  "waiting-worst": WaitingWorstScreen,
  "waiting-vip": WaitingVipScreen,
  "waiting-vip-live": WaitingVipLiveScreen,
  landing: LandingScreen,
  "tv-landing": TvLandingScreen,
  "tv-full-tonight": TvFullTonightScreen,
  "tv-lobby": TvLobbyScreen,
  "tv-lobby-worst": TvLobbyWorstScreen,
  "tv-lobby-empty": TvLobbyEmptyScreen,
  "tv-lobby-alone": TvLobbyAloneScreen,
  "tv-lobby-short": TvLobbyShortScreen,
  "tv-game-picker": TvGamePickerScreen,
  "tv-final-scores": TvFinalScoresScreen,
  "tv-final-scores-worst": TvFinalScoresWorstScreen,
  "tv-final-scores-sketch-phone": TvFinalScoresSketchPhoneScreen,
  "tv-final-scores-doodle-bluff": TvFinalScoresDoodleBluffScreen,
  "tv-final-scores-ranks": TvFinalScoresRanksScreen,
  "tv-final-scores-all-tied": TvFinalScoresAllTiedScreen,
  "tv-final-scores-all-tied-crown": TvFinalScoresAllTiedCrownScreen,
  "tv-credits": TvCreditsScreen,
  credits: PhoneCreditsScreen,
  "tv-privacy": TvPrivacyScreen,
  privacy: PhonePrivacyScreen,
  "tv-reconnecting": TvReconnectingScreen,
  "keepsake-states": KeepsakeStatesScreen,
  "join-typed": JoinTypedScreen,
  "avatar-picker-taken": AvatarPickerTakenScreen,
  "lobby-no-tv": LobbyNoTvScreen,
  "vip-controls-no-tv": VipControlsNoTvScreen,
  "vip-controls-no-tv-blocked": VipControlsNoTvBlockedScreen,
  "vip-controls-too-many": VipControlsTooManyScreen,
  "vip-controls-few-prompts": VipControlsFewPromptsScreen,
  "tv-game-picker-no-content": TvGamePickerNoContentScreen,
  "tv-final-scores-long-winner": TvFinalScoresLongWinnerScreen,
  "tv-final-scores-early-end": TvFinalScoresEarlyEndScreen,
  "results-game-removed": ResultsGameRemovedScreen,
  "results-game-removed-vip": ResultsGameRemovedVipScreen,
  "tv-final-scores-game-removed": TvFinalScoresGameRemovedScreen,
  "tv-landing-6": () => <TvLandingWith count={6} />,
  "tv-game-picker-6": () => <TvGamePickerWith count={6} />,
  "tv-landing-10": () => <TvLandingWith count={10} />,
  "tv-game-picker-10": () => <TvGamePickerWith count={10} />,
} satisfies Record<string, () => JSX.Element>;

/** A `Map` rather than the object itself, so a lookup by an arbitrary string needs no cast. */
const APP_SCREEN_BY_ID = new Map<string, () => JSX.Element>([
  ...Object.entries(APP_SCREEN_COMPONENTS),
  ...LIVE_SCREENS.map((spec): [string, () => JSX.Element] => [spec.appId, () => <LiveScreen spec={spec} />]),
]);

/** Every `appId` `screens.ts`'s `APP_SCREENS` can name — a test holds the two lists in step. */
export const APP_SCREEN_IDS: readonly string[] = [...APP_SCREEN_BY_ID.keys()];

export function appScreenById(appId: string): (() => JSX.Element) | null {
  return APP_SCREEN_BY_ID.get(appId) ?? null;
}
