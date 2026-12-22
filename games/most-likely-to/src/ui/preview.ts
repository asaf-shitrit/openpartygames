// Sample Most Likely To screens for previews and UI tests, driven off a fixed server clock.
import type {
  AvatarId,
  HostRoomView,
  PlayerId,
  PlayerRoomView,
  PlayerSummary,
} from "@opg/protocol";
import { DEFAULT_ROOM_OPTIONS } from "@opg/protocol";
import type { PreviewMoment, PreviewStep } from "@opg/ui";
import { isReactPhase, REVEAL_MS } from "../state";
import type {
  MltHostView,
  MltPlayerView,
  MltReveal,
} from "../state";

const SERVER_NOW = 1735689600000;

const MAYA = "maya";
const DOV = "dov";
const PRIYA = "priya";
const SAM = "sam";
const NOA = "noa";
const LEO = "leo";
/** A player who was kicked mid-reveal: in the frozen reveal, gone from the room. */
const ZED = "zed";

const VOTE_DEADLINE = SERVER_NOW + 18000;
const REVEAL_DEADLINE = SERVER_NOW + 1000;

/** A reveal already at its 11s mark, so previews and tests render the settled end state. */
export const REVEAL_PREVIEW_START = SERVER_NOW - 11000;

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
const PROMPT = "forget their own birthday party";

const TOTALS = {
  [MAYA]: 2000,
  [DOV]: 1500,
  [PRIYA]: 1500,
  [SAM]: 1000,
  [NOA]: 1000,
  [LEO]: 500,
} satisfies Record<PlayerId, number>;

/** Dov takes 4 votes; Leo voted for Maya and Dov voted for Leo. */
const PICKED_REVEAL: MltReveal = {
  playerIds: ALL_IDS,
  tally: {
    [DOV]: [MAYA, PRIYA, SAM, NOA],
    [LEO]: [DOV],
    [MAYA]: [LEO],
  },
  outcome: { kind: "picked", pickedId: DOV },
  matchedIds: [MAYA, PRIYA, SAM, NOA],
};

/** Dov and Priya tie 2-2. */
const TIE_REVEAL: MltReveal = {
  playerIds: ALL_IDS,
  tally: {
    [DOV]: [MAYA, SAM],
    [PRIYA]: [DOV, NOA],
    [LEO]: [PRIYA],
    [MAYA]: [LEO],
  },
  outcome: { kind: "tie", tiedIds: [DOV, PRIYA] },
  matchedIds: [MAYA, DOV, SAM, NOA],
};

/** Every vote went somewhere different. */
const SPLIT_REVEAL: MltReveal = {
  playerIds: ALL_IDS,
  tally: {
    [MAYA]: [LEO],
    [DOV]: [MAYA],
    [PRIYA]: [DOV],
    [SAM]: [PRIYA],
    [NOA]: [SAM],
    [LEO]: [NOA],
  },
  outcome: { kind: "split" },
  matchedIds: [],
};

const NO_VOTES_REVEAL: MltReveal = {
  playerIds: ALL_IDS,
  tally: {},
  outcome: { kind: "no-votes" },
  matchedIds: [],
};

/** Zed was the pick, then got kicked mid-reveal: the frozen reveal still shows the tile. */
const KICKED_REVEAL: MltReveal = {
  playerIds: [...ALL_IDS, ZED],
  tally: {
    [ZED]: [MAYA, DOV, PRIYA],
    [SAM]: [NOA, LEO],
    [NOA]: [SAM],
  },
  outcome: { kind: "picked", pickedId: ZED },
  matchedIds: [MAYA, DOV, PRIYA],
};

/** Points for the matched voters of a reveal. */
function pointsFor(reveal: MltReveal): Record<PlayerId, number> {
  return Object.fromEntries(
    ALL_IDS.map((id) => [id, reveal.matchedIds.includes(id) ? 500 : 0]),
  );
}

const HOST_BASE = {
  roundNumber: 7,
  roundCount: 10,
  prompt: PROMPT,
  playerIds: ALL_IDS,
  totals: TOTALS,
};

const hostVote: MltHostView = {
  ...HOST_BASE,
  phase: "vote",
  votedIds: [MAYA, DOV, SAM, LEO],
  reveal: null,
  pointsThisRound: null,
};

function hostReveal(reveal: MltReveal): MltHostView {
  return {
    ...HOST_BASE,
    phase: "reveal",
    votedIds: [],
    reveal,
    pointsThisRound: pointsFor(reveal),
  };
}

const PHONE_BASE = {
  roundNumber: 7,
  roundCount: 10,
  prompt: PROMPT,
  voteCandidates: ALL_IDS,
  playerCount: ALL_IDS.length,
  totals: TOTALS,
};

const phoneVoteSelecting: MltPlayerView = {
  ...PHONE_BASE,
  phase: "vote",
  myVote: null,
  votedCount: 3,
  reveal: null,
  myPoints: null,
};

const phoneVoteLocked: MltPlayerView = {
  ...phoneVoteSelecting,
  myVote: PRIYA,
  votedCount: 4,
};

function phoneReveal(
  reveal: MltReveal,
  myVote: PlayerId | null,
  myPoints: number,
): MltPlayerView {
  return {
    ...PHONE_BASE,
    phase: "reveal",
    myVote,
    votedCount: 0,
    reveal,
    myPoints,
  };
}

interface RoomTiming {
  deadline: number | null;
  timerStartedAt?: number | null;
  /** The host view a no-TV phone stages, or null for a shared-screen room. */
  stage?: MltHostView | null;
  /** The room's cast, when it is not the usual six. */
  players?: PlayerSummary[];
}

function commonRoom(view: MltHostView | MltPlayerView, timing: RoomTiming) {
  const { deadline, timerStartedAt = null, stage = null, players = PLAYERS } = timing;
  return {
    code: "BKTZ",
    sharedScreen: stage === null,
    hostConnected: stage === null,
    phase: "in-game" as const,
    lobbyScreen: "join" as const,
    players,
    vipId: players.find((each) => each.isVip)?.id ?? MAYA,
    locked: false,
    games: [],
    selectedGameId: "most-likely-to",
    packs: [],
    lastResult: null,
    game: { id: "most-likely-to", canReact: isReactPhase(view.phase), view, deadline, timerStartedAt, stage },
    serverNow: SERVER_NOW,
    contentLanguage: "en" as const,
    options: DEFAULT_ROOM_OPTIONS,
  };
}

function hostRoom(
  view: MltHostView,
  deadline: number | null,
  timerStartedAt: number | null = null,
  players: PlayerSummary[] = PLAYERS,
): HostRoomView {
  return { role: "host", ...commonRoom(view, { deadline, timerStartedAt, players }) };
}

function playerRoom(
  view: MltPlayerView,
  you: PlayerId,
  timing: RoomTiming,
): PlayerRoomView {
  return { role: "player", you, ...commonRoom(view, timing) };
}

// ---------- Worst case ----------
//
// The layout suite measures these, so they carry the most punishing content the game can
// actually serve: the longest prompt any Most Likely To pack ships, and a full room of players
// whose names all sit at the protocol's limit. The ballot and the reveal are lists of names, so
// this matters most here. A guard test compares STRESS_TEXT against the packs so new content
// re-arms this fixture instead of slipping past.

/** The longest prompt in any Most Likely To pack (most-likely-friends.json). */
export const STRESS_TEXT = "vanish from the group chat then flood it with memes";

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

const STRESS_IDS: PlayerId[] = STRESS_PLAYERS.map((each) => each.id);
const STRESS_TOTALS: Record<PlayerId, number> = Object.fromEntries(
  STRESS_PLAYERS.map((each, index) => [each.id, 2000 - index * 200]),
);

const STRESS_HOST_BASE = {
  roundNumber: 7,
  roundCount: 10,
  prompt: STRESS_TEXT,
  playerIds: STRESS_IDS,
  totals: STRESS_TOTALS,
};

const stressHostVote: MltHostView = {
  ...STRESS_HOST_BASE,
  phase: "vote",
  votedIds: ["stress-0", "stress-2", "stress-3", "stress-6"],
  reveal: null,
  pointsThisRound: null,
};

/** Two votes each for four players: the widest tie a full room can make. */
const STRESS_TIE_REVEAL: MltReveal = {
  playerIds: STRESS_IDS,
  tally: {
    "stress-0": ["stress-1", "stress-2"],
    "stress-1": ["stress-0", "stress-3"],
    "stress-4": ["stress-5", "stress-6"],
    "stress-7": ["stress-4", "stress-7"],
  },
  outcome: { kind: "tie", tiedIds: ["stress-0", "stress-1", "stress-4", "stress-7"] },
  matchedIds: STRESS_IDS,
};

/** Every player voted; the top pick took votes from most of the room. */
const STRESS_REVEAL: MltReveal = {
  playerIds: STRESS_IDS,
  tally: {
    "stress-1": ["stress-0", "stress-2", "stress-3", "stress-4", "stress-5"],
    "stress-6": ["stress-1", "stress-7"],
    "stress-0": ["stress-6"],
  },
  outcome: { kind: "picked", pickedId: "stress-1" },
  matchedIds: ["stress-0", "stress-2", "stress-3", "stress-4", "stress-5"],
};

function stressPointsFor(reveal: MltReveal): Record<PlayerId, number> {
  return Object.fromEntries(
    STRESS_IDS.map((id) => [id, reveal.matchedIds.includes(id) ? 500 : 0]),
  );
}

function stressHostRevealOf(reveal: MltReveal): MltHostView {
  return {
    ...STRESS_HOST_BASE,
    phase: "reveal",
    votedIds: [],
    reveal,
    pointsThisRound: stressPointsFor(reveal),
  };
}

const stressHostReveal = stressHostRevealOf(STRESS_REVEAL);
const stressHostTie = stressHostRevealOf(STRESS_TIE_REVEAL);

const STRESS_PHONE_BASE = {
  roundNumber: 7,
  roundCount: 10,
  prompt: STRESS_TEXT,
  voteCandidates: STRESS_IDS,
  playerCount: STRESS_IDS.length,
  totals: STRESS_TOTALS,
};

const stressPhoneVoteSelecting: MltPlayerView = {
  ...STRESS_PHONE_BASE,
  phase: "vote",
  myVote: null,
  votedCount: 4,
  reveal: null,
  myPoints: null,
};

const stressPhoneReveal: MltPlayerView = {
  ...STRESS_PHONE_BASE,
  phase: "reveal",
  myVote: "stress-1",
  votedCount: 0,
  reveal: STRESS_REVEAL,
  myPoints: 500,
};

// ---------- Final rounds ----------
//
// The last two rounds pay double, and the badge that says so takes room in every header. These
// are the worst-case screens again, so the layout suite measures the badge where space is tightest.

/** Every award doubled, as the rules pay it in a final round. */
function doubled(points: Record<PlayerId, number>): Record<PlayerId, number> {
  return Object.fromEntries(Object.entries(points).map(([id, amount]) => [id, amount * 2]));
}

const NEXT_TO_LAST = { roundNumber: 9, roundCount: 10, pointsMultiplier: 2 };
const LAST = { roundNumber: 10, roundCount: 10, pointsMultiplier: 2 };

const finalHostVote: MltHostView = { ...hostVote, ...NEXT_TO_LAST };
const finalPhoneVote: MltPlayerView = { ...phoneVoteSelecting, ...NEXT_TO_LAST };
const finalStressHostVote: MltHostView = { ...stressHostVote, ...LAST };
const finalStressHostReveal: MltHostView = {
  ...stressHostReveal,
  ...LAST,
  pointsThisRound: doubled(stressPointsFor(STRESS_REVEAL)),
};
const finalStressPhoneVote: MltPlayerView = { ...stressPhoneVoteSelecting, ...NEXT_TO_LAST };
const finalStressPhoneReveal: MltPlayerView = { ...stressPhoneReveal, ...LAST, myPoints: 1000 };

export interface MltPreview {
  label: string;
  surface: "host" | "phone";
  view: MltHostView | MltPlayerView;
  room: HostRoomView | PlayerRoomView;
  /** The host view a no-TV phone stages alongside `view`; undefined for a shared-screen preview. */
  stage?: MltHostView;
  /** Played after mount, for a state the view does not carry: a name picked but not sent. */
  steps?: readonly PreviewStep[];
}

/**
 * Deadline only, no `timerStartedAt`: the dev gallery freezes its clock at
 * `timerStartedAt ?? serverNow` (`apps/web/src/dev/screens.ts`), and a phase-start
 * `timerStartedAt` would freeze `now` and the reveal's own beat-anchor to the same instant,
 * always landing on elapsed 0 — the intro beat, forever. Falling back to `deadline - REVEAL_MS`
 * for the anchor (see `anchorAt`) keeps the frozen clock and the reveal's start time apart, so
 * these previews actually land on the beat their label promises instead of the teaser that
 * plays before it. `REVEAL_DEADLINE` is `SERVER_NOW + 1000`, so the resulting anchor is
 * `REVEAL_PREVIEW_START` exactly — this only routes to it through the deadline instead of
 * setting it directly.
 */
function hostRevealPreview(label: string, reveal: MltReveal): MltPreview {
  const view = hostReveal(reveal);
  return {
    label,
    surface: "host",
    view,
    room: hostRoom(view, REVEAL_DEADLINE),
  };
}

function phoneRevealPreview(
  label: string,
  you: PlayerId,
  view: MltPlayerView,
): MltPreview {
  return {
    label,
    surface: "phone",
    view,
    room: playerRoom(view, you, { deadline: REVEAL_DEADLINE }),
  };
}

/** Priya's ballot with Dov picked and not yet locked in. */
const PICK_DOV: readonly PreviewStep[] = [{ press: "button", text: "Dov" }];

/** A no-TV phone partway through or at the end of a reveal, carrying the stage itself. */
function noTvRevealPreview(
  label: string,
  you: PlayerId,
  view: MltPlayerView,
  extra: { stage: MltHostView; deadline?: number; players?: PlayerSummary[] },
): MltPreview {
  const { stage, deadline = REVEAL_DEADLINE, players } = extra;
  return {
    label,
    surface: "phone",
    view,
    room: playerRoom(view, you, { deadline, stage, players }),
    stage,
  };
}

/** The clock stands 6s into the reveal: every mark drawn, the verdict still to land. */
const SUSPENSE_DEADLINE = SERVER_NOW + REVEAL_MS - 6000;

/** A prompt from the Hebrew packs and Hebrew names, for reading the TV right to left. */
const HEBREW_PROMPT = "לשכוח את הסיסמה לחשבון";
const HEBREW_PLAYERS: PlayerSummary[] = [
  player(MAYA, "מאיה", "star", { isVip: true }),
  player(DOV, "דב", "toast", { crowns: 2 }),
  player(PRIYA, "פריה", "drop", { crowns: 1 }),
  player(SAM, "סם", "cloud"),
  player(NOA, "נועה", "cat"),
  player(LEO, "ליאו", "mushroom"),
];

function hebrewHostPreview(label: string, base: MltHostView, deadline: number): MltPreview {
  const view: MltHostView = { ...base, prompt: HEBREW_PROMPT };
  return { label, surface: "host", view, room: hostRoom(view, deadline, null, HEBREW_PLAYERS) };
}

export const mostLikelyToPreviews: MltPreview[] = [
  {
    label: "Host: vote",
    surface: "host",
    view: hostVote,
    room: hostRoom(hostVote, VOTE_DEADLINE),
  },
  hostRevealPreview("Host: reveal picked", PICKED_REVEAL),
  hostRevealPreview("Host: reveal tie", TIE_REVEAL),
  hostRevealPreview("Host: reveal split", SPLIT_REVEAL),
  hostRevealPreview("Host: reveal no votes", NO_VOTES_REVEAL),
  hostRevealPreview("Host: reveal after kick", KICKED_REVEAL),
  {
    label: "Phone: Dov vote selecting",
    surface: "phone",
    view: phoneVoteSelecting,
    room: playerRoom(phoneVoteSelecting, DOV, { deadline: VOTE_DEADLINE }),
  },
  {
    label: "Phone: Dov vote locked in",
    surface: "phone",
    view: phoneVoteLocked,
    room: playerRoom(phoneVoteLocked, DOV, { deadline: VOTE_DEADLINE }),
  },
  phoneRevealPreview(
    "Phone: Maya reveal matched",
    MAYA,
    phoneReveal(PICKED_REVEAL, DOV, 500),
  ),
  phoneRevealPreview(
    "Phone: Leo reveal missed",
    LEO,
    phoneReveal(PICKED_REVEAL, MAYA, 0),
  ),
  phoneRevealPreview(
    "Phone: Dov reveal picked",
    DOV,
    phoneReveal(PICKED_REVEAL, LEO, 0),
  ),
  phoneRevealPreview(
    "Phone: Priya reveal tie",
    PRIYA,
    phoneReveal(TIE_REVEAL, LEO, 0),
  ),
  phoneRevealPreview(
    "Phone: Sam reveal split",
    SAM,
    phoneReveal(SPLIT_REVEAL, PRIYA, 0),
  ),
  phoneRevealPreview(
    "Phone: Noa reveal sat out",
    NOA,
    phoneReveal(NO_VOTES_REVEAL, null, 0),
  ),
  {
    label: "Phone (no-TV): Dov vote selecting",
    surface: "phone",
    view: phoneVoteSelecting,
    room: playerRoom(phoneVoteSelecting, DOV, {
      deadline: VOTE_DEADLINE,
      stage: hostVote,
    }),
    stage: hostVote,
  },
  {
    label: "Phone (no-TV): Dov vote locked in",
    surface: "phone",
    view: phoneVoteLocked,
    room: playerRoom(phoneVoteLocked, DOV, {
      deadline: VOTE_DEADLINE,
      stage: hostVote,
    }),
    stage: hostVote,
  },
  {
    label: "Phone (no-TV): Priya reveal settled",
    surface: "phone",
    view: phoneReveal(PICKED_REVEAL, DOV, 500),
    room: playerRoom(phoneReveal(PICKED_REVEAL, DOV, 500), PRIYA, {
      deadline: REVEAL_DEADLINE,
      stage: hostReveal(PICKED_REVEAL),
    }),
    stage: hostReveal(PICKED_REVEAL),
  },
  {
    label: "Host: worst case, vote (8 long names, longest prompt)",
    surface: "host",
    view: stressHostVote,
    room: hostRoom(stressHostVote, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal (8 long names, longest prompt)",
    surface: "host",
    view: stressHostReveal,
    room: hostRoom(stressHostReveal, REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, ballot (8 long names, longest prompt)",
    surface: "phone",
    view: stressPhoneVoteSelecting,
    room: playerRoom(stressPhoneVoteSelecting, "stress-1", {
      deadline: VOTE_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, reveal matched (8 long names, longest prompt)",
    surface: "phone",
    view: stressPhoneReveal,
    // Deadline only, no `timerStartedAt` — see the comment on `phoneRevealPreview`: this
    // lands the frozen dev-gallery clock past the personal beat instead of on the intro.
    room: playerRoom(stressPhoneReveal, "stress-0", {
      deadline: REVEAL_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone (no-TV): worst case, ballot (8 long names, longest prompt)",
    surface: "phone",
    view: stressPhoneVoteSelecting,
    room: playerRoom(stressPhoneVoteSelecting, "stress-1", {
      deadline: VOTE_DEADLINE,
      stage: stressHostVote,
      players: STRESS_PLAYERS,
    }),
    stage: stressHostVote,
  },
  {
    label: "Phone (no-TV): worst case, reveal (8 long names, longest prompt)",
    surface: "phone",
    view: stressPhoneReveal,
    // Deadline only, no `timerStartedAt`, for the same reason as the fixture above.
    room: playerRoom(stressPhoneReveal, "stress-0", {
      deadline: REVEAL_DEADLINE,
      stage: stressHostReveal,
      players: STRESS_PLAYERS,
    }),
    stage: stressHostReveal,
  },
  noTvRevealPreview("Phone (no-TV): Priya reveal tie", PRIYA, phoneReveal(TIE_REVEAL, LEO, 0), {
    stage: hostReveal(TIE_REVEAL),
  }),
  noTvRevealPreview("Phone (no-TV): Sam reveal split", SAM, phoneReveal(SPLIT_REVEAL, PRIYA, 0), {
    stage: hostReveal(SPLIT_REVEAL),
  }),
  {
    label: "Host: worst case, four-way tie (8 long names, longest prompt)",
    surface: "host",
    view: stressHostTie,
    room: hostRoom(stressHostTie, REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  noTvRevealPreview(
    "Phone (no-TV): worst case, four-way tie (8 long names, longest prompt)",
    "stress-0",
    { ...stressPhoneReveal, reveal: STRESS_TIE_REVEAL },
    { stage: stressHostTie, players: STRESS_PLAYERS },
  ),
  noTvRevealPreview(
    "Phone (no-TV): worst case, verdict incoming (8 long names, longest prompt)",
    "stress-0",
    stressPhoneReveal,
    { stage: stressHostReveal, players: STRESS_PLAYERS, deadline: SUSPENSE_DEADLINE },
  ),
  {
    label: "Phone: Priya vote picked",
    surface: "phone",
    view: phoneVoteSelecting,
    room: playerRoom(phoneVoteSelecting, PRIYA, { deadline: VOTE_DEADLINE }),
    steps: PICK_DOV,
  },
  {
    label: "Phone (no-TV): Priya vote picked",
    surface: "phone",
    view: phoneVoteSelecting,
    room: playerRoom(phoneVoteSelecting, PRIYA, { deadline: VOTE_DEADLINE, stage: hostVote }),
    stage: hostVote,
    steps: PICK_DOV,
  },
  hebrewHostPreview("Host: vote, Hebrew prompt", hostVote, VOTE_DEADLINE),
  hebrewHostPreview("Host: reveal picked, Hebrew prompt", hostReveal(PICKED_REVEAL), REVEAL_DEADLINE),
  {
    label: "Host: final rounds, vote",
    surface: "host",
    view: finalHostVote,
    room: hostRoom(finalHostVote, VOTE_DEADLINE),
  },
  {
    label: "Phone (no-TV): final rounds, vote",
    surface: "phone",
    view: finalPhoneVote,
    room: playerRoom(finalPhoneVote, DOV, { deadline: VOTE_DEADLINE, stage: finalHostVote }),
    stage: finalHostVote,
  },
  {
    label: "Host: worst case, final round, vote (8 long names, longest prompt)",
    surface: "host",
    view: finalStressHostVote,
    room: hostRoom(finalStressHostVote, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, final round, reveal (8 long names, longest prompt)",
    surface: "host",
    view: finalStressHostReveal,
    room: hostRoom(finalStressHostReveal, REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, final rounds, ballot (8 long names, longest prompt)",
    surface: "phone",
    view: finalStressPhoneVote,
    room: playerRoom(finalStressPhoneVote, "stress-1", {
      deadline: VOTE_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone (no-TV): worst case, final round, reveal (8 long names, longest prompt)",
    surface: "phone",
    view: finalStressPhoneReveal,
    room: playerRoom(finalStressPhoneReveal, "stress-0", {
      deadline: REVEAL_DEADLINE,
      stage: finalStressHostReveal,
      players: STRESS_PLAYERS,
    }),
    stage: finalStressHostReveal,
  },
];

function revealMoment(
  host: string,
  chip: string,
  phones: readonly string[],
  noTvPhones: readonly string[] = [],
): PreviewMoment {
  return { host, chip, durationMs: REVEAL_MS, phones, noTvPhones };
}

/** The reveal previews `/dev/moments` replays, each with the phones watching the same reveal. */
export const mostLikelyToMoments: PreviewMoment[] = [
  revealMoment(
    "Host: reveal picked",
    "picked",
    ["Phone: Maya reveal matched", "Phone: Leo reveal missed", "Phone: Dov reveal picked"],
    ["Phone (no-TV): Priya reveal settled"],
  ),
  revealMoment(
    "Host: reveal tie",
    "tie",
    ["Phone: Priya reveal tie"],
    ["Phone (no-TV): Priya reveal tie"],
  ),
  revealMoment(
    "Host: reveal split",
    "split",
    ["Phone: Sam reveal split"],
    ["Phone (no-TV): Sam reveal split"],
  ),
  revealMoment("Host: reveal no votes", "no votes", ["Phone: Noa reveal sat out"]),
  revealMoment("Host: reveal after kick", "after kick", []),
];
