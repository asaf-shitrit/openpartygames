// Sample states for the Real or Nah screens (design/sample-data driven).
import type {
  AvatarId,
  HostRoomView,
  PlayerId,
  PlayerRoomView,
  PlayerSummary,
} from "@opg/protocol";
import { DEFAULT_ROOM_OPTIONS } from "@opg/protocol";
import type { Fact } from "@opg/sdk";
import type { PreviewMoment, PreviewStep } from "@opg/ui";
import { RON_REVEAL, revealDurationMs } from "../reveal-plan";
import {
  isReactPhase,
  LIE_MAX_LENGTH,
  planLiesOf,
  RON_MINUTES,
  type RonFooledLie,
  type RonHostOption,
  type RonHostView,
  type RonPlayerOption,
  type RonPlayerView,
  type RonReveal,
} from "../types";
import { ROOMY_TEXT_LIMIT } from "./vote-layout";

const SERVER_NOW = 1735689600000;
const WRITE_DEADLINE = SERVER_NOW + 38000;
/** Some seconds on from the empty field, which is how long thinking up a lie takes. */
const TYPED_DEADLINE = SERVER_NOW + 21000;
const VOTE_DEADLINE = SERVER_NOW + 19000;

/**
 * The instant every reveal fixture is defined to have started. `HostReveal.test.tsx` and
 * `PhoneReveal.test.tsx` mount the component directly (bypassing the dev gallery) and drive
 * it with a clock of `RON_REVEAL_PREVIEW_START + elapsedMs`, so every reveal fixture's own
 * `startedAt` — computed by `revealDeadlineFor` below — has to resolve back to exactly this
 * value for that elapsed-since-start math to hold across every fixture, whatever its own
 * duration. Its distance from `SERVER_NOW` has no meaning on its own; only `revealDeadlineFor`
 * and `revealPreviewNow` (below) care about it, and both route through it deliberately.
 */
export const RON_REVEAL_PREVIEW_START = SERVER_NOW - RON_REVEAL.capMs - 500;

/**
 * The `deadline` a reveal fixture needs so that `anchorAt` (in `@opg/ui`) resolves its own
 * `startedAt` to exactly `RON_REVEAL_PREVIEW_START` — never `timerStartedAt` itself: the dev
 * gallery freezes its clock at `timerStartedAt ?? serverNow` (`apps/web/src/dev/screens.ts`),
 * so a fixture that set `timerStartedAt` directly would freeze the gallery's clock and the
 * reveal's own beat-anchor to that same instant, always landing on elapsed 0 — the intro beat,
 * forever, never the settled state the label promises. Passing only a `deadline` keeps them
 * apart: `timerStartedAt` stays null, so `anchorAt` falls back to `deadline - duration` for its
 * own start time, landing on `RON_REVEAL_PREVIEW_START` regardless of this reveal's `duration`.
 */
function revealDeadlineFor(reveal: RonReveal): number {
  return RON_REVEAL_PREVIEW_START + revealDurationMs({ lies: planLiesOf(reveal) });
}

const MAYA = "maya";
const DOV = "dov";
const PRIYA = "priya";
const SAM = "sam";
const NOA = "noa";
const LEO = "leo";

export const RON_PREVIEW_FACT: Fact = {
  id: "emu-war",
  prompt: "In 1932, the Australian army went to war against ____ and lost.",
  answer: "emus",
  alternates: ["emu"],
  decoys: ["kangaroos", "rabbits", "cane toads"],
  source: { title: "Emu War", url: "https://en.wikipedia.org/wiki/Emu_War" },
};

function player(
  id: PlayerId,
  name: string,
  avatar: AvatarId,
  extra: { crowns?: number; isVip?: boolean } = {},
): PlayerSummary {
  return {
    id,
    name,
    avatar,
    connected: true,
    isVip: extra.isVip ?? false,
    crowns: extra.crowns ?? 0,
    waitingForNextGame: false,
  };
}

const PLAYERS: PlayerSummary[] = [
  player(MAYA, "Maya", "star", { isVip: true }),
  player(DOV, "Dov", "toast", { crowns: 2 }),
  player(PRIYA, "Priya", "drop", { crowns: 1 }),
  player(SAM, "Sam", "cloud"),
  player(NOA, "Noa", "cat"),
  player(LEO, "Leo", "mushroom"),
];

const ALL_IDS = PLAYERS.map((p) => p.id);
const VOTED = [MAYA, LEO, NOA, PRIYA];
const TOTALS = {
  [MAYA]: 1500,
  [DOV]: 1000,
  [PRIYA]: 0,
  [SAM]: 0,
  [NOA]: 500,
  [LEO]: 1000,
} satisfies Record<PlayerId, number>;

const HOST_OPTIONS: RonHostOption[] = [
  { id: "o1", text: "rabbits" },
  { id: "o2", text: "kangaroos" },
  { id: "o3", text: "emus" },
  { id: "o4", text: "cane toads" },
  { id: "o5", text: "koalas" },
  { id: "o6", text: "dingoes" },
  { id: "o7", text: "a swarm of locusts" },
];

const PLAYER_OPTIONS: RonPlayerOption[] = HOST_OPTIONS.map((option) => ({
  ...option,
  mine: option.id === "o4",
}));

const LIES: RonFooledLie[] = [
  {
    optionId: "o4",
    text: "cane toads",
    authorId: DOV,
    fooledIds: [SAM, NOA],
    points: 1000,
  },
  {
    optionId: "o1",
    text: "rabbits",
    authorId: NOA,
    fooledIds: [PRIYA],
    points: 500,
  },
  {
    optionId: "o6",
    text: "dingoes",
    authorId: MAYA,
    fooledIds: [DOV],
    points: 500,
  },
  {
    optionId: "o5",
    text: "koalas",
    authorId: SAM,
    fooledIds: [],
    points: 0,
  },
  {
    optionId: "o7",
    text: "a swarm of locusts",
    authorId: PRIYA,
    fooledIds: [],
    points: 0,
  },
  {
    optionId: "o2",
    text: "kangaroos",
    authorId: LEO,
    fooledIds: [],
    points: 0,
  },
];

const REVEAL: RonReveal = {
  truthOptionId: "o3",
  answer: "emus",
  source: RON_PREVIEW_FACT.source,
  foundByIds: [MAYA, LEO],
  lies: LIES,
};

/** The same lie, but stripped of anyone it fooled (a dud). */
function asDud(lie: RonFooledLie): RonFooledLie {
  return {
    optionId: lie.optionId,
    text: lie.text,
    authorId: lie.authorId,
    fooledIds: [],
    points: 0,
  };
}

/** Dov found the truth and his own lie fooled nobody. */
const REVEAL_DOV_FOUND: RonReveal = {
  ...REVEAL,
  foundByIds: [MAYA, DOV, LEO],
  lies: LIES.map((lie) => (lie.authorId === DOV ? asDud(lie) : lie)),
};

/** Dov never sent a lie before the write deadline. */
const REVEAL_DOV_MISSED: RonReveal = {
  ...REVEAL,
  lies: LIES.filter((lie) => lie.authorId !== DOV),
};

/** A house decoy line nobody wrote, e.g. after a player dropped mid-fact. */
const HOUSE_LIE: RonFooledLie = {
  optionId: "o8",
  text: "a surprisingly large lizard",
  authorId: null,
  fooledIds: [PRIYA],
  points: 0,
};

const REVEAL_WITH_HOUSE_LIE: RonReveal = {
  ...REVEAL,
  lies: [...LIES, HOUSE_LIE],
};

/**
 * The same reveal, with the decoy as Priya's only fooled-by: "rabbits" stops fooling her, so
 * her phone names the house lie instead of a player's lie.
 */
const REVEAL_PRIYA_HOUSE_LIE: RonReveal = {
  ...REVEAL_WITH_HOUSE_LIE,
  lies: REVEAL_WITH_HOUSE_LIE.lies.map((lie) =>
    lie.optionId === "o1" ? { ...lie, fooledIds: [] } : lie,
  ),
};

/** Nobody's lie fooled anybody: duds only, no lie beats to play. */
const REVEAL_ALL_DUDS: RonReveal = {
  ...REVEAL,
  lies: LIES.map(asDud),
};

/** Exactly two foolers (Dov and Noa) plus a dud (Maya's dingoes). */
const REVEAL_TWO_FOOLERS: RonReveal = {
  ...REVEAL,
  lies: LIES.map((lie) => (lie.optionId === "o6" ? asDud(lie) : lie)),
};

/**
 * Noa was kicked mid-reveal: their fooling lie ("rabbits") is gone from `lies`
 * (`onPlayerRemoved` anonymizes, then filters, a removed player's own option), but
 * `planLies` stays frozen from the moment the reveal started, so the beat still plays.
 */
const REVEAL_AFTER_KICK: RonReveal = {
  ...REVEAL,
  planLies: LIES.map((lie) => ({
    optionId: lie.optionId,
    fooledCount: lie.fooledIds.length,
  })),
  lies: LIES.filter((lie) => lie.optionId !== "o1"),
};

/** Dov's own lie fooled nobody, but his vote landed on Maya's fooling lie. */
const REVEAL_DOV_WAS_FOOLED: RonReveal = {
  ...REVEAL,
  lies: LIES.map((lie) => (lie.authorId === DOV ? asDud(lie) : lie)),
};

/**
 * Dov's lie fooled two people; Dov himself neither found the truth nor was fooled. The base
 * `REVEAL` already has Dov authoring a fooling lie, but it *also* has Dov fooled by Maya's
 * "dingoes" (his own vote landed there) — the generic "Phone: reveal" preview covers that
 * combination already, so this fixture turns "dingoes" into a dud to isolate the
 * author-fooled-people card on its own, without a second, unrelated fooled-by card on top.
 */
const REVEAL_DOV_AUTHORED_FOOLING: RonReveal = {
  ...REVEAL,
  lies: LIES.map((lie) => (lie.optionId === "o6" ? asDud(lie) : lie)),
};

const HOST_BASE = {
  factNumber: 2,
  factCount: 6,
  prompt: RON_PREVIEW_FACT.prompt,
  playerIds: ALL_IDS,
};

const hostWrite: RonHostView = {
  ...HOST_BASE,
  phase: "write",
  submittedIds: [MAYA, DOV, NOA, LEO],
  votedIds: [],
  totals: TOTALS,
  options: null,
  reveal: null,
  pointsThisFact: null,
};

const hostVote: RonHostView = {
  ...HOST_BASE,
  phase: "vote",
  submittedIds: ALL_IDS,
  votedIds: VOTED,
  totals: TOTALS,
  options: HOST_OPTIONS,
  reveal: null,
  pointsThisFact: null,
};

const hostReveal: RonHostView = {
  ...HOST_BASE,
  phase: "reveal",
  submittedIds: ALL_IDS,
  votedIds: ALL_IDS,
  totals: TOTALS,
  options: HOST_OPTIONS,
  reveal: REVEAL,
  pointsThisFact: TOTALS,
};

const hostRevealHouse: RonHostView = {
  ...hostReveal,
  reveal: REVEAL_WITH_HOUSE_LIE,
};

/** 0 foolers: every lie fooled nobody. */
const hostRevealAllDuds: RonHostView = {
  ...hostReveal,
  reveal: REVEAL_ALL_DUDS,
};

/** 2 foolers plus a dud. */
const hostRevealTwoFoolers: RonHostView = {
  ...hostReveal,
  reveal: REVEAL_TWO_FOOLERS,
};

/** A lie's beat still plays after its author was kicked mid-reveal. */
const hostRevealAfterKick: RonHostView = {
  ...hostReveal,
  reveal: REVEAL_AFTER_KICK,
};

const PLAYER_BASE = {
  factNumber: 2,
  factCount: 6,
  prompt: RON_PREVIEW_FACT.prompt,
  playerCount: ALL_IDS.length,
  totals: TOTALS,
};

const phoneWrite: RonPlayerView = {
  ...PLAYER_BASE,
  phase: "write",
  myLie: null,
  lieError: null,
  canAutoLie: true,
  submittedCount: 4,
  myPick: null,
  options: null,
  reveal: null,
  myPoints: null,
};

const phoneWriteError: RonPlayerView = {
  ...phoneWrite,
  lieError: "truth",
};

const phoneWriteDuplicate: RonPlayerView = {
  ...phoneWrite,
  lieError: "duplicate",
};

const phoneWriteInvalid: RonPlayerView = {
  ...phoneWrite,
  lieError: "invalid",
};

const phoneWriteLocked: RonPlayerView = {
  ...phoneWrite,
  myLie: "cane toads",
  canAutoLie: false,
};

const phoneVote: RonPlayerView = {
  ...PLAYER_BASE,
  phase: "vote",
  myLie: "cane toads",
  lieError: null,
  submittedCount: ALL_IDS.length,
  myPick: null,
  options: PLAYER_OPTIONS,
  reveal: null,
  myPoints: null,
};

const phoneVoteLocked: RonPlayerView = {
  ...phoneVote,
  myPick: "o6",
};

const phoneReveal: RonPlayerView = {
  ...phoneVote,
  phase: "reveal",
  myPick: "o6",
  reveal: REVEAL,
  myPoints: 1000,
};

const phoneRevealFound: RonPlayerView = {
  ...phoneReveal,
  reveal: REVEAL_DOV_FOUND,
};

const phoneRevealNoLie: RonPlayerView = {
  ...phoneReveal,
  myLie: null,
  reveal: REVEAL_DOV_MISSED,
  myPoints: 0,
};

/** Dov's own lie fooled nobody, but Maya's lie fooled him. */
const phoneRevealWasFooled: RonPlayerView = {
  ...phoneVote,
  phase: "reveal",
  myPick: "o6",
  reveal: REVEAL_DOV_WAS_FOOLED,
  myPoints: 0,
};

/** Priya's only fooled-by is the house decoy, which no player wrote. */
const phoneRevealHouseLie: RonPlayerView = {
  ...phoneVote,
  phase: "reveal",
  myPick: "o8",
  reveal: REVEAL_PRIYA_HOUSE_LIE,
  myPoints: 0,
};

/** Dov's own lie fooled two people; he picked a dud and wasn't fooled or right. */
const phoneRevealAuthoredFooling: RonPlayerView = {
  ...phoneVote,
  phase: "reveal",
  myPick: "o1",
  reveal: REVEAL_DOV_AUTHORED_FOOLING,
  myPoints: 1000,
};

interface CommonRoomOptions {
  players?: PlayerSummary[];
  /** Overridden only by a reveal preview — see `hostRevealRoom`'s comment for why. */
  serverNow?: number;
}

function commonRoom(
  view: RonHostView | RonPlayerView,
  deadline: number | null,
  timerStartedAt: number | null = null,
  options: CommonRoomOptions = {},
) {
  const { players = PLAYERS, serverNow = SERVER_NOW } = options;
  return {
    code: "BKTZ",
    sharedScreen: true,
    hostConnected: true,
    phase: "in-game" as const,
    lobbyScreen: "join" as const,
    players,
    vipId: players[0]?.id ?? MAYA,
    locked: false,
    games: [
      {
        id: "real-or-nah",
        name: "Real or Nah",
        blurb: "Write fake answers to real facts. Fool your friends.",
        minPlayers: 3,
        maxPlayers: 8,
        minutes: RON_MINUTES,
        hasQuick: true,
        noTv: false,
        hasContentInLanguage: true,
      },
    ],
    selectedGameId: "real-or-nah",
    packs: [
      {
        id: "starter-facts",
        name: "Starter facts",
        rating: "family" as const,
        enabled: true,
        itemCount: 6,
      },
    ],
    lastResult: null,
    game: { id: "real-or-nah", canReact: isReactPhase(view.phase), view, stage: null, deadline, timerStartedAt },
    serverNow,
    contentLanguage: "en" as const,
    options: DEFAULT_ROOM_OPTIONS,
  };
}

function hostRoom(
  view: RonHostView,
  deadline: number | null,
  timerStartedAt: number | null = null,
  players: PlayerSummary[] = PLAYERS,
): HostRoomView {
  return {
    role: "host",
    ...commonRoom(view, deadline, timerStartedAt, { players }),
  };
}

/**
 * A reveal room for the dev gallery, which freezes its clock at the room's own `serverNow`
 * (see `apps/web/src/dev/screens.ts`'s `timingOf`). Landing that frozen clock just before
 * standings — rather than the fully-played-out instant `revealDeadlineFor`'s `deadline`
 * reproduces for `HostReveal.test.tsx`/`PhoneReveal.test.tsx` — is what keeps these previews
 * distinct from each other: several of them (a house lie, all-duds, two-foolers, a kick) share
 * the same `totals`, so once standings land they all render the identical standings screen,
 * and `distinct-previews.spec.ts` catches that collapse. Pre-standings, each still shows the
 * duds/lies/truth its own label promises.
 */
function revealPreviewNow(reveal: RonReveal): number {
  const duration = revealDurationMs({ lies: planLiesOf(reveal) });
  return RON_REVEAL_PREVIEW_START + duration - RON_REVEAL.standingsMs - 250;
}

function hostRevealRoom(
  view: RonHostView,
  reveal: RonReveal,
  players: PlayerSummary[] = PLAYERS,
): HostRoomView {
  return {
    role: "host",
    ...commonRoom(view, revealDeadlineFor(reveal), null, {
      players,
      serverNow: revealPreviewNow(reveal),
    }),
  };
}

interface PlayerRoomCast {
  you?: PlayerId;
  players?: PlayerSummary[];
}

function playerRoom(
  view: RonPlayerView,
  deadline: number | null,
  timerStartedAt: number | null = null,
  cast: PlayerRoomCast = {},
): PlayerRoomView {
  const { you = DOV, players = PLAYERS } = cast;
  return {
    role: "player",
    you,
    ...commonRoom(view, deadline, timerStartedAt, { players }),
  };
}

/** The phone counterpart of `hostRevealRoom` — see its comment for why `serverNow` moves. */
function playerRevealRoom(
  view: RonPlayerView,
  reveal: RonReveal,
  cast: PlayerRoomCast = {},
): PlayerRoomView {
  const { you = DOV, players = PLAYERS } = cast;
  return {
    role: "player",
    you,
    ...commonRoom(view, revealDeadlineFor(reveal), null, {
      players,
      serverNow: revealPreviewNow(reveal),
    }),
  };
}

// ---------- Worst case ----------
//
// The layout suite measures these, so they carry the most punishing content the game can
// actually serve: the longest prompt any real-or-nah pack ships, a truth answer and house
// decoy at their longest, a player-written lie at LIE_MAX_LENGTH, and a full room of players
// whose names all sit at the protocol's limit. scripts/content-stress.test.ts fails when a
// pack ships something longer, so new content re-arms these fixtures instead of slipping past.

/**
 * The widest prompt in any real-or-nah pack, in the body face it actually renders in
 * (starter-facts.json's Google-naming fact: 91 characters, same as the shortest-war fact, but
 * wider — it runs heavier on w and m). scripts/content-stress.test.ts holds this against the
 * packs by character count as a cheap first check; e2e/layout/content-width.spec.ts holds it
 * against the packs by rendered width, which is what actually decides whether it fits.
 */
export const STRESS_TEXT =
  "Before it was called Google, Larry Page and Sergey Brin's search engine was nicknamed ____.";

/** The longest truth answer in any real-or-nah pack. */
const STRESS_ANSWER = "laser pointer";

/** The longest decoy in any real-or-nah pack, used as an authorless house lie. */
const STRESS_DECOY = "Great Wall of China";

/** A player-written lie at LIE_MAX_LENGTH, the longest a player can submit. */
const STRESS_LIE = "a completely made up story about ferrets";

/** Eight players, the room ceiling, each named at NAME_MAX_LENGTH. */
const STRESS_NAMES = [
  "Wilhelmina A",
  "Wilhelmina B",
  "Wilhelmina C",
  "Wilhelmina D",
  "Wilhelmina E",
  "Wilhelmina F",
  "Wilhelmina G",
  "Wilhelmina H",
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

const STRESS_PLAYERS: PlayerSummary[] = STRESS_NAMES.map((name, index) =>
  player(`stress-${index}`, name, STRESS_AVATARS[index] ?? "star", {
    crowns: index % 3,
    isVip: index === 0,
  }),
);

const STRESS_IDS = STRESS_PLAYERS.map((each) => each.id);
const STRESS_ME = "stress-1";

const STRESS_TOTALS: Record<PlayerId, number> = Object.fromEntries(
  STRESS_PLAYERS.map((each, index) => [each.id, 1500 - index * 100]),
);

const STRESS_HOST_BASE = {
  factNumber: 2,
  factCount: 6,
  prompt: STRESS_TEXT,
  playerIds: STRESS_IDS,
};

const STRESS_PLAYER_BASE = {
  factNumber: 2,
  factCount: 6,
  prompt: STRESS_TEXT,
  playerCount: STRESS_IDS.length,
  totals: STRESS_TOTALS,
};

const stressHostWrite: RonHostView = {
  ...STRESS_HOST_BASE,
  phase: "write",
  submittedIds: STRESS_IDS.slice(0, 5),
  votedIds: [],
  totals: STRESS_TOTALS,
  options: null,
  reveal: null,
  pointsThisFact: null,
};

const STRESS_HOST_OPTIONS: RonHostOption[] = [
  { id: "o1", text: STRESS_DECOY },
  { id: "o2", text: STRESS_ANSWER },
  { id: "o3", text: STRESS_LIE },
  { id: "o4", text: "cane toads" },
];

/**
 * Lies at LIE_MAX_LENGTH with no spaces at all: a kid holding one key down, or a pasted URL.
 * A long sentence wraps between its words; these have nowhere to break, so each card has to
 * break them mid-word. The widest letters the body face has, so nothing is wider. Eight of
 * them, every player's, is the tallest the vote grid gets.
 */
const STRESS_UNBROKEN_LIES = ["W", "M", "Q", "W", "M", "Q", "W", "M"].map((letter) =>
  letter.repeat(LIE_MAX_LENGTH),
);

const STRESS_UNBROKEN_OPTIONS: RonHostOption[] = [
  ...STRESS_UNBROKEN_LIES.map((text, index) => ({ id: `u${index + 1}`, text })),
  { id: "t1", text: STRESS_ANSWER },
];

const stressHostVoteUnbroken: RonHostView = {
  ...STRESS_HOST_BASE,
  phase: "vote",
  submittedIds: STRESS_IDS,
  votedIds: STRESS_IDS.slice(0, 3),
  totals: STRESS_TOTALS,
  options: STRESS_UNBROKEN_OPTIONS,
  reveal: null,
  pointsThisFact: null,
};

/**
 * One lie short of the above: eight cards, two rows of four at the design's size if the lies
 * were short. These are not, so the cards still go five to a row.
 */
const stressHostVoteUnbrokenEight: RonHostView = {
  ...stressHostVoteUnbroken,
  options: STRESS_UNBROKEN_OPTIONS.slice(1),
};

/**
 * The tallest two rows of four the design's size is asked to hold: eight cards, seven of them
 * the longest lie that still gets it (ROOMY_TEXT_LIMIT), in the widest letters, unbroken.
 */
const stressHostVoteUnbrokenRoomy: RonHostView = {
  ...stressHostVoteUnbroken,
  options: [
    ...STRESS_UNBROKEN_LIES.slice(1).map((lie, index) => ({
      id: `u${index + 2}`,
      text: lie.slice(0, ROOMY_TEXT_LIMIT),
    })),
    { id: "t1", text: STRESS_ANSWER },
  ],
};

const stressHostVote: RonHostView = {
  ...STRESS_HOST_BASE,
  phase: "vote",
  submittedIds: STRESS_IDS,
  votedIds: STRESS_IDS.slice(0, 6),
  totals: STRESS_TOTALS,
  options: STRESS_HOST_OPTIONS,
  reveal: null,
  pointsThisFact: null,
};

const STRESS_LIES: RonFooledLie[] = [
  {
    optionId: "o3",
    text: STRESS_LIE,
    authorId: STRESS_IDS[1] ?? null,
    fooledIds: [STRESS_IDS[2] ?? "stress-2", STRESS_IDS[3] ?? "stress-3"],
    points: 1000,
  },
  {
    optionId: "o1",
    text: STRESS_DECOY,
    authorId: null,
    fooledIds: [STRESS_IDS[4] ?? "stress-4"],
    points: 0,
  },
  {
    optionId: "o4",
    text: "cane toads",
    authorId: STRESS_IDS[5] ?? null,
    fooledIds: [],
    points: 0,
  },
];

const STRESS_REVEAL: RonReveal = {
  truthOptionId: "o2",
  answer: STRESS_ANSWER,
  source: { title: "Shortest war", url: "https://en.wikipedia.org/wiki/Anglo-Zanzibar_War" },
  foundByIds: STRESS_IDS.slice(6),
  lies: STRESS_LIES,
};

const stressHostReveal: RonHostView = {
  ...STRESS_HOST_BASE,
  phase: "reveal",
  submittedIds: STRESS_IDS,
  votedIds: STRESS_IDS,
  totals: STRESS_TOTALS,
  options: STRESS_HOST_OPTIONS,
  reveal: STRESS_REVEAL,
  pointsThisFact: STRESS_TOTALS,
};

/**
 * Eight lies, the most a full room can produce: every player writes one, and nothing caps the
 * option list (see `buildOptions` in ../index.ts — `MIN_OPTIONS` tops it up, nothing trims it).
 * Every lie is at LIE_MAX_LENGTH, so the table below the fact has to hold eight rows of the
 * longest text a player can submit, at the TV's 28px floor, on a stage that does not scroll.
 */
const STRESS_TABLE_LIE_TAILS = [
  "ferrets",
  "badgers",
  "wombats",
  "marmots",
  "gophers",
  "muskrat",
  "lemming",
  "raccoon",
];

function stressTableLie(index: number): string {
  return `a completely made up story about ${STRESS_TABLE_LIE_TAILS[index] ?? "ferrets"}`;
}

/**
 * Every lie fooled nobody because all eight players found the truth. This is the reveal's two
 * tallest states at once: eight rows in the lies table, and eight names in the truth card's
 * "Found by" — one is only reachable when the other is, since a vote spent on the truth is a
 * vote no lie collected.
 */
const STRESS_ALL_DUDS_LIES: RonFooledLie[] = STRESS_IDS.map((id, index) => ({
  optionId: `d${index + 1}`,
  text: stressTableLie(index),
  authorId: id,
  fooledIds: [],
  points: 0,
}));

const STRESS_ALL_DUDS_REVEAL: RonReveal = {
  truthOptionId: "t1",
  answer: STRESS_ANSWER,
  source: { title: "Shortest war", url: "https://en.wikipedia.org/wiki/Anglo-Zanzibar_War" },
  foundByIds: STRESS_IDS,
  lies: STRESS_ALL_DUDS_LIES,
};

const stressHostRevealAllDuds: RonHostView = {
  ...STRESS_HOST_BASE,
  phase: "reveal",
  submittedIds: STRESS_IDS,
  votedIds: STRESS_IDS,
  totals: STRESS_TOTALS,
  options: STRESS_HOST_OPTIONS,
  reveal: STRESS_ALL_DUDS_REVEAL,
  pointsThisFact: STRESS_TOTALS,
};

/**
 * The widest a "Fooled" cell gets: one lie took everyone who did not write it. Seven avatars
 * and the "Fooled everyone!" callout share a cell with seven other rows still on the table —
 * and, as above, this is only reachable when every other lie is a dud.
 */
const STRESS_ONE_FOOLER_LIES: RonFooledLie[] = STRESS_IDS.map((id, index) => ({
  optionId: `d${index + 1}`,
  text: stressTableLie(index),
  authorId: id,
  fooledIds: index === 0 ? STRESS_IDS.slice(1) : [],
  points: index === 0 ? (STRESS_IDS.length - 1) * 500 : 0,
}));

const STRESS_ONE_FOOLER_REVEAL: RonReveal = {
  ...STRESS_ALL_DUDS_REVEAL,
  foundByIds: STRESS_IDS.slice(0, 1),
  lies: STRESS_ONE_FOOLER_LIES,
};

const stressHostRevealOneFooler: RonHostView = {
  ...stressHostRevealAllDuds,
  reveal: STRESS_ONE_FOOLER_REVEAL,
};

/**
 * One lie took six of the seven players who could pick it, so the callout counts ("Fooled 6
 * people!") instead of saying "Fooled everyone!". The one player it missed found the truth.
 */
const STRESS_SIX_FOOLED_REVEAL: RonReveal = {
  ...STRESS_ONE_FOOLER_REVEAL,
  foundByIds: STRESS_IDS.slice(7),
  lies: STRESS_IDS.map((id, index) => ({
    optionId: `d${index + 1}`,
    text: stressTableLie(index),
    authorId: id,
    fooledIds: index === 0 ? STRESS_IDS.slice(1, 7) : [],
    points: index === 0 ? 6 * 500 : 0,
  })),
};

const stressHostRevealSixFooled: RonHostView = {
  ...stressHostRevealAllDuds,
  reveal: STRESS_SIX_FOOLED_REVEAL,
};

const stressPhoneWrite: RonPlayerView = {
  ...STRESS_PLAYER_BASE,
  phase: "write",
  myLie: null,
  lieError: null,
  canAutoLie: true,
  submittedCount: 5,
  myPick: null,
  options: null,
  reveal: null,
  myPoints: null,
};

const stressPhoneWriteLocked: RonPlayerView = {
  ...stressPhoneWrite,
  myLie: STRESS_LIE,
  canAutoLie: false,
};

const STRESS_PLAYER_OPTIONS: RonPlayerOption[] = STRESS_HOST_OPTIONS.map((option) => ({
  id: option.id,
  text: option.text,
  mine: option.id === "o3",
}));

const stressPhoneVote: RonPlayerView = {
  ...STRESS_PLAYER_BASE,
  phase: "vote",
  myLie: STRESS_LIE,
  lieError: null,
  submittedCount: STRESS_IDS.length,
  myPick: null,
  options: STRESS_PLAYER_OPTIONS,
  reveal: null,
  myPoints: null,
};

const stressPhoneReveal: RonPlayerView = {
  ...stressPhoneVote,
  phase: "reveal",
  myPick: "o1",
  reveal: STRESS_REVEAL,
  myPoints: 500,
};

// ---------- Final round ----------
//
// The last fact pays double, and the badge that says so takes room in every header. The tightest
// screens again, so the layout suite measures the badge there.

const FINAL = { factNumber: 6, factCount: 6, pointsMultiplier: 2 };

/** A reveal as the rules freeze it in the final round: every lie's points doubled. */
function doubledReveal(reveal: RonReveal): RonReveal {
  return { ...reveal, lies: reveal.lies.map((lie) => ({ ...lie, points: lie.points * 2 })) };
}

const FINAL_ONE_FOOLER_REVEAL = doubledReveal(STRESS_ONE_FOOLER_REVEAL);
const FINAL_FOUND_REVEAL = doubledReveal(REVEAL_DOV_FOUND);

const finalHostWrite: RonHostView = { ...hostWrite, ...FINAL };
const finalPhoneWrite: RonPlayerView = { ...phoneWrite, ...FINAL };
const finalPhoneFound: RonPlayerView = {
  ...phoneRevealFound,
  ...FINAL,
  reveal: FINAL_FOUND_REVEAL,
  myPoints: 2000,
};
const finalStressHostVote: RonHostView = { ...stressHostVoteUnbroken, ...FINAL };
const finalStressHostReveal: RonHostView = {
  ...stressHostRevealOneFooler,
  ...FINAL,
  reveal: FINAL_ONE_FOOLER_REVEAL,
};
const finalStressPhoneWrite: RonPlayerView = { ...stressPhoneWrite, ...FINAL };
const finalStressPhoneVote: RonPlayerView = { ...stressPhoneVote, ...FINAL };

export const realOrNahPreviews: Array<{
  label: string;
  surface: "host" | "phone";
  view: RonHostView | RonPlayerView;
  room: HostRoomView | PlayerRoomView;
  steps?: readonly PreviewStep[];
}> = [
  {
    label: "Host: write",
    surface: "host",
    view: hostWrite,
    room: hostRoom(hostWrite, WRITE_DEADLINE),
  },
  {
    label: "Host: vote",
    surface: "host",
    view: hostVote,
    room: hostRoom(hostVote, VOTE_DEADLINE),
  },
  {
    label: "Host: reveal, 3 foolers",
    surface: "host",
    view: hostReveal,
    room: hostRevealRoom(hostReveal, REVEAL),
  },
  {
    label: "Host: reveal with a house lie",
    surface: "host",
    view: hostRevealHouse,
    room: hostRevealRoom(hostRevealHouse, REVEAL_WITH_HOUSE_LIE),
  },
  {
    label: "Host: reveal, 0 foolers (duds only)",
    surface: "host",
    view: hostRevealAllDuds,
    room: hostRevealRoom(hostRevealAllDuds, REVEAL_ALL_DUDS),
  },
  {
    label: "Host: reveal, 2 foolers plus a dud",
    surface: "host",
    view: hostRevealTwoFoolers,
    room: hostRevealRoom(hostRevealTwoFoolers, REVEAL_TWO_FOOLERS),
  },
  {
    label: "Host: reveal after a kick",
    surface: "host",
    view: hostRevealAfterKick,
    room: hostRevealRoom(hostRevealAfterKick, REVEAL_AFTER_KICK),
  },
  {
    label: "Phone: Dov writing",
    surface: "phone",
    view: phoneWrite,
    room: playerRoom(phoneWrite, WRITE_DEADLINE),
  },
  {
    label: "Phone: lie was the truth",
    surface: "phone",
    view: phoneWriteError,
    room: playerRoom(phoneWriteError, WRITE_DEADLINE),
  },
  {
    label: "Phone: lie already taken",
    surface: "phone",
    view: phoneWriteDuplicate,
    room: playerRoom(phoneWriteDuplicate, WRITE_DEADLINE),
  },
  {
    label: "Phone: lie the wrong length",
    surface: "phone",
    view: phoneWriteInvalid,
    room: playerRoom(phoneWriteInvalid, WRITE_DEADLINE),
  },
  {
    label: "Phone: lie locked in",
    surface: "phone",
    view: phoneWriteLocked,
    room: playerRoom(phoneWriteLocked, WRITE_DEADLINE),
  },
  {
    label: "Phone: Dov voting",
    surface: "phone",
    view: phoneVote,
    room: playerRoom(phoneVote, VOTE_DEADLINE),
  },
  {
    label: "Phone: vote locked in",
    surface: "phone",
    view: phoneVoteLocked,
    room: playerRoom(phoneVoteLocked, VOTE_DEADLINE),
  },
  {
    label: "Phone: reveal",
    surface: "phone",
    view: phoneReveal,
    room: playerRevealRoom(phoneReveal, REVEAL),
  },
  {
    label: "Phone: Dov found the truth",
    surface: "phone",
    view: phoneRevealFound,
    room: playerRevealRoom(phoneRevealFound, REVEAL_DOV_FOUND),
  },
  {
    label: "Phone: Dov missed a round",
    surface: "phone",
    view: phoneRevealNoLie,
    room: playerRevealRoom(phoneRevealNoLie, REVEAL_DOV_MISSED),
  },
  {
    label: "Phone: Dov was fooled",
    surface: "phone",
    view: phoneRevealWasFooled,
    room: playerRevealRoom(phoneRevealWasFooled, REVEAL_DOV_WAS_FOOLED),
  },
  {
    label: "Phone: Priya fooled by the house lie",
    surface: "phone",
    view: phoneRevealHouseLie,
    room: playerRevealRoom(phoneRevealHouseLie, REVEAL_PRIYA_HOUSE_LIE, { you: PRIYA }),
  },
  {
    label: "Phone: Dov's lie fooled people",
    surface: "phone",
    view: phoneRevealAuthoredFooling,
    room: playerRevealRoom(phoneRevealAuthoredFooling, REVEAL_DOV_AUTHORED_FOOLING),
  },
  {
    label: "Phone: worst case, writing a lie (91-char prompt, 8 long names)",
    surface: "phone",
    view: stressPhoneWrite,
    room: playerRoom(stressPhoneWrite, WRITE_DEADLINE, null, {
      you: STRESS_ME,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, lie locked in (40-char lie)",
    surface: "phone",
    view: stressPhoneWriteLocked,
    room: playerRoom(stressPhoneWriteLocked, WRITE_DEADLINE, null, {
      you: STRESS_ME,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, voting (40-char lie, 19-char decoy, 8 long names)",
    surface: "phone",
    view: stressPhoneVote,
    room: playerRoom(stressPhoneVote, VOTE_DEADLINE, null, {
      you: STRESS_ME,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, reveal (91-char prompt, 13-char answer, 8 long names)",
    surface: "phone",
    view: stressPhoneReveal,
    room: playerRevealRoom(stressPhoneReveal, STRESS_REVEAL, {
      you: STRESS_ME,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Host: worst case, write (91-char prompt, 8 long names)",
    surface: "host",
    view: stressHostWrite,
    room: hostRoom(stressHostWrite, WRITE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, vote (40-char lie, 19-char decoy)",
    surface: "host",
    view: stressHostVote,
    room: hostRoom(stressHostVote, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, vote (8 unbroken 40-char lies)",
    surface: "host",
    view: stressHostVoteUnbroken,
    room: hostRoom(stressHostVoteUnbroken, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, vote (7 unbroken 40-char lies)",
    surface: "host",
    view: stressHostVoteUnbrokenEight,
    room: hostRoom(stressHostVoteUnbrokenEight, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, vote (7 unbroken 24-char lies, design-size cards)",
    surface: "host",
    view: stressHostVoteUnbrokenRoomy,
    room: hostRoom(stressHostVoteUnbrokenRoomy, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal (40-char lie, 13-char answer, 8 long names)",
    surface: "host",
    view: stressHostReveal,
    room: hostRevealRoom(stressHostReveal, STRESS_REVEAL, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal table (8 duds, 8 finders, 40-char lies)",
    surface: "host",
    view: stressHostRevealAllDuds,
    room: hostRevealRoom(stressHostRevealAllDuds, STRESS_ALL_DUDS_REVEAL, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal table (8 lies, one fooled seven)",
    surface: "host",
    view: stressHostRevealOneFooler,
    room: hostRevealRoom(stressHostRevealOneFooler, STRESS_ONE_FOOLER_REVEAL, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal table (8 lies, one fooled six)",
    surface: "host",
    view: stressHostRevealSixFooled,
    room: hostRevealRoom(stressHostRevealSixFooled, STRESS_SIX_FOOLED_REVEAL, STRESS_PLAYERS),
  },
  // The states below live in the component, not the view, so each is played with `steps`.
  {
    label: "Phone: Dov writing, lie typed",
    surface: "phone",
    view: phoneWrite,
    room: playerRoom(phoneWrite, TYPED_DEADLINE),
    steps: [{ type: "cane toads" }],
  },
  {
    label: "Phone: Dov voting, dingoes picked",
    surface: "phone",
    view: phoneVote,
    room: playerRoom(phoneVote, VOTE_DEADLINE),
    steps: [{ press: "button", text: "dingoes" }],
  },
  {
    label: "Host: final round, write",
    surface: "host",
    view: finalHostWrite,
    room: hostRoom(finalHostWrite, WRITE_DEADLINE),
  },
  {
    label: "Phone: final round, writing",
    surface: "phone",
    view: finalPhoneWrite,
    room: playerRoom(finalPhoneWrite, WRITE_DEADLINE),
  },
  {
    label: "Phone: final round, Dov found the truth",
    surface: "phone",
    view: finalPhoneFound,
    room: playerRevealRoom(finalPhoneFound, FINAL_FOUND_REVEAL),
  },
  {
    label: "Host: worst case, final round, vote (8 unbroken 40-char lies)",
    surface: "host",
    view: finalStressHostVote,
    room: hostRoom(finalStressHostVote, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, final round, reveal table (8 lies, one fooled seven)",
    surface: "host",
    view: finalStressHostReveal,
    room: hostRevealRoom(finalStressHostReveal, FINAL_ONE_FOOLER_REVEAL, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, final round, writing a lie (91-char prompt, 8 long names)",
    surface: "phone",
    view: finalStressPhoneWrite,
    room: playerRoom(finalStressPhoneWrite, WRITE_DEADLINE, null, {
      you: STRESS_ME,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, final round, voting (40-char lie, 19-char decoy, 8 long names)",
    surface: "phone",
    view: finalStressPhoneVote,
    room: playerRoom(finalStressPhoneVote, VOTE_DEADLINE, null, {
      you: STRESS_ME,
      players: STRESS_PLAYERS,
    }),
  },
];

function revealMoment(
  host: string,
  chip: string,
  reveal: RonReveal,
  phones: readonly string[] = [],
): PreviewMoment {
  return {
    host,
    chip,
    durationMs: revealDurationMs({ lies: planLiesOf(reveal) }),
    phones,
    noTvPhones: [],
  };
}

/**
 * The reveal previews `/dev/moments` replays. Each reveal runs as long as its own lies need;
 * Real or Nah has no no-TV mode, so no moment has a no-TV phone.
 */
export const realOrNahMoments: PreviewMoment[] = [
  revealMoment("Host: reveal, 3 foolers", "3 foolers", REVEAL, [
    "Phone: reveal",
    "Phone: Dov found the truth",
    "Phone: Dov missed a round",
    "Phone: Dov was fooled",
    "Phone: Dov's lie fooled people",
  ]),
  revealMoment("Host: reveal with a house lie", "house lie", REVEAL_WITH_HOUSE_LIE, [
    "Phone: Priya fooled by the house lie",
  ]),
  revealMoment("Host: reveal, 0 foolers (duds only)", "duds only", REVEAL_ALL_DUDS),
  revealMoment("Host: reveal, 2 foolers plus a dud", "2 foolers", REVEAL_TWO_FOOLERS),
  revealMoment("Host: reveal after a kick", "after a kick", REVEAL_AFTER_KICK),
];
