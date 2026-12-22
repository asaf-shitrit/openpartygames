// Sample Doodle Bluff screens for previews and UI tests, driven off a fixed server clock.
// Shape follows games/most-likely-to/src/ui/preview.ts.
import type { AvatarId, HostRoomView, PlayerId, PlayerRoomView, PlayerSummary } from "@opg/protocol";
import { DEFAULT_ROOM_OPTIONS } from "@opg/protocol";
import type { PreviewMoment, PreviewStep } from "@opg/ui";
import { GALLERY_MS, isReactPhase, REVEAL_MS, TITLE_MS } from "../state";
import type { DoodleHostView, DoodlePlayerView, DoodleReveal } from "../state";
import {
  CAT_ON_SKATEBOARD,
  DOG_ON_SCOOTER,
  DUCK_ON_UNICYCLE,
  FISH_ON_BICYCLE,
  HAMSTER_IN_TROLLEY,
  LIZARD_SKIING,
  OWL_SKATEBOARDING,
  SQUIRREL_DRIVING_BUS,
} from "./fixtures/doodles";

const SERVER_NOW = 1735689600000;

const MAYA = "maya";
const DOV = "dov";
const PRIYA = "priya";
const SAM = "sam";

const DRAW_DEADLINE = SERVER_NOW + 90000;
/** Inside DRAW_SINGLE_MS, the shorter clock of a room dealt one drawing each. */
const DRAW_SINGLE_DEADLINE = SERVER_NOW + 60000;
const TITLE_DEADLINE = SERVER_NOW + 20000;
const VOTE_DEADLINE = SERVER_NOW + 15000;
const REVEAL_DEADLINE = SERVER_NOW + 1000;
const GALLERY_DEADLINE = SERVER_NOW + 40000;
/** 1.4s into the title phase: the drawing is still replaying. */
const INKING_DEADLINE = SERVER_NOW + TITLE_MS - 1400;
/** 6.6s into the reveal: every lie has landed and the truth has not. */
const LIES_LANDED_DEADLINE = SERVER_NOW + REVEAL_MS - 6600;


function player(id: PlayerId, name: string, avatar: AvatarId, isVip = false): PlayerSummary {
  return { id, name, avatar, connected: true, isVip, crowns: 0, waitingForNextGame: false };
}

const PLAYERS: PlayerSummary[] = [
  player(MAYA, "Maya", "star", true),
  player(DOV, "Dov", "toast"),
  player(PRIYA, "Priya", "drop"),
  player(SAM, "Sam", "cloud"),
];

const ALL_IDS = PLAYERS.map((p) => p.id);
const TOTALS = { [MAYA]: 2000, [DOV]: 1500, [PRIYA]: 1500, [SAM]: 1000 } satisfies Record<PlayerId, number>;

/** Two bare strokes. The worst-case screens use it, so their size comes from words, not ink. */
const SAMPLE_DOODLE = {
  v: 1 as const,
  s: [
    { c: 0, d: 400, g: 0, p: [300, 500, 120, -80, 120, 80, 120, -80] },
    { c: 2, d: 260, g: 120, p: [600, 300, -60, 120, -60, -120] },
  ],
};

const FOUND_REVEAL: DoodleReveal = {
  artistId: PRIYA,
  drawingId: `${PRIYA}:0`,
  doodle: DOG_ON_SCOOTER,
  truthOptionId: "o1",
  prompt: "a dog on a scooter",
  foundByIds: [MAYA, SAM],
  titles: [
    { optionId: "o2", text: "a cat riding a skateboard", authorId: DOV, fooledIds: [], points: 0 },
    { optionId: "o3", text: "a duck on a unicycle", authorId: null, fooledIds: [], points: 0 },
  ],
  artistPoints: 1000,
};

const NOBODY_FOUND_REVEAL: DoodleReveal = {
  ...FOUND_REVEAL,
  foundByIds: [],
  artistPoints: 0,
  titles: [
    { optionId: "o2", text: "a cat riding a skateboard", authorId: DOV, fooledIds: [MAYA, SAM], points: 1000 },
  ],
};

const HOST_BASE = { roundNumber: 3, roundCount: 8, playerIds: ALL_IDS, totals: TOTALS };

const hostDraw: DoodleHostView = {
  ...HOST_BASE,
  phase: "draw",
  drawnIds: [MAYA, DOV],
  drawnCounts: { [MAYA]: 2, [DOV]: 2, [PRIYA]: 1, [SAM]: 0 },
  dealtCounts: { [MAYA]: 2, [DOV]: 2, [PRIYA]: 2, [SAM]: 2 },
  artistId: null,
  doodle: null,
  writtenIds: [],
  votedIds: [],
  options: null,
  reveal: null,
  pointsThisRound: null,
  gallery: null,
};

const hostTitle: DoodleHostView = {
  ...HOST_BASE,
  phase: "title",
  drawnIds: ALL_IDS,
  drawnCounts: {},
  artistId: PRIYA,
  doodle: DOG_ON_SCOOTER,
  writtenIds: [MAYA],
  votedIds: [],
  options: null,
  reveal: null,
  pointsThisRound: null,
  gallery: null,
};

const hostVote: DoodleHostView = {
  ...HOST_BASE,
  phase: "vote",
  drawnIds: ALL_IDS,
  drawnCounts: {},
  artistId: PRIYA,
  doodle: DOG_ON_SCOOTER,
  writtenIds: [MAYA, DOV, SAM],
  votedIds: [MAYA],
  options: [
    { id: "o1", text: "a dog on a scooter" },
    { id: "o2", text: "a cat riding a skateboard" },
    { id: "o3", text: "a duck on a unicycle" },
  ],
  reveal: null,
  pointsThisRound: null,
  gallery: null,
};

function hostReveal(reveal: DoodleReveal): DoodleHostView {
  return {
    ...HOST_BASE,
    phase: "reveal",
    drawnIds: ALL_IDS,
    drawnCounts: {},
    artistId: reveal.artistId,
    doodle: reveal.doodle,
    writtenIds: [],
    votedIds: [],
    options: null,
    reveal,
    pointsThisRound: { [MAYA]: 1000, [DOV]: 0, [PRIYA]: reveal.artistPoints, [SAM]: 1000 },
    gallery: null,
  };
}

const hostGallery: DoodleHostView = {
  ...HOST_BASE,
  phase: "gallery",
  drawnIds: ALL_IDS,
  drawnCounts: {},
  artistId: null,
  doodle: null,
  writtenIds: [],
  votedIds: [],
  options: null,
  reveal: null,
  pointsThisRound: null,
  gallery: [
    { drawingId: `${PRIYA}:0`, artistId: PRIYA, doodle: DOG_ON_SCOOTER, title: "a dog on a scooter", shown: true, foundByCount: 2 },
    { drawingId: `${DOV}:0`, artistId: DOV, doodle: SQUIRREL_DRIVING_BUS, title: "a squirrel driving a bus", shown: false, foundByCount: null },
  ],
};

const PHONE_BASE = { playerCount: ALL_IDS.length, roundNumber: 3, roundCount: 8, totals: TOTALS };

const phoneDraw: DoodlePlayerView = {
  ...PHONE_BASE,
  phase: "draw",
  myPrompts: [
    { drawingId: `${DOV}:0`, prompt: "a cat riding a skateboard" },
    { drawingId: `${DOV}:1`, prompt: "a squirrel driving a bus" },
  ],
  myStrokeCounts: { [`${DOV}:0`]: 3 },
  myDone: {},
  drawnCount: 1,
  currentDrawingId: null,
  isArtist: false,
  doodle: null,
  myTitle: null,
  titleError: null,
  titledCount: 0,
  options: null,
  myVote: null,
  votedCount: 0,
  reveal: null,
  myPoints: null,
};

function phoneTitle(overrides: Partial<DoodlePlayerView>): DoodlePlayerView {
  return {
    ...PHONE_BASE,
    phase: "title",
    myPrompts: [],
    myStrokeCounts: {},
    myDone: {},
    drawnCount: ALL_IDS.length,
    currentDrawingId: `${PRIYA}:0`,
    isArtist: false,
    doodle: DOG_ON_SCOOTER,
    myTitle: null,
    titleError: null,
    titledCount: 1,
    options: null,
    myVote: null,
    votedCount: 0,
    reveal: null,
    myPoints: null,
    ...overrides,
  };
}

const phoneVoteSelecting: DoodlePlayerView = {
  ...phoneTitle({}),
  phase: "vote",
  titledCount: 3,
  options: [
    { id: "o1", text: "a dog on a scooter", mine: false },
    { id: "o2", text: "a cat riding a skateboard", mine: true },
    { id: "o3", text: "a duck on a unicycle", mine: false },
  ],
};

function phoneReveal(reveal: DoodleReveal, meIsArtist: boolean, myVote: PlayerId | null, myPoints: number): DoodlePlayerView {
  return {
    ...PHONE_BASE,
    phase: "reveal",
    myPrompts: [],
    myStrokeCounts: {},
    myDone: {},
    drawnCount: ALL_IDS.length,
    currentDrawingId: reveal.drawingId,
    isArtist: meIsArtist,
    doodle: reveal.doodle,
    myTitle: null,
    titleError: null,
    titledCount: 0,
    options: null,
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
  stage?: DoodleHostView | null;
  /** The room's cast, when it is not the usual four. */
  players?: PlayerSummary[];
}

function commonRoom(view: DoodleHostView | DoodlePlayerView, timing: RoomTiming) {
  const { deadline, timerStartedAt = null, stage = null, players = PLAYERS } = timing;
  return {
    code: "BKTZ",
    sharedScreen: stage === null,
    hostConnected: stage === null,
    phase: "in-game" as const,
    lobbyScreen: "join" as const,
    players,
    vipId: players[0]?.id ?? MAYA,
    locked: false,
    games: [],
    selectedGameId: "doodle-bluff",
    packs: [],
    lastResult: null,
    game: { id: "doodle-bluff", canReact: isReactPhase(view.phase), view, deadline, timerStartedAt, stage },
    serverNow: SERVER_NOW,
    contentLanguage: "en" as const,
    options: DEFAULT_ROOM_OPTIONS,
  };
}

function hostRoom(
  view: DoodleHostView,
  deadline: number | null,
  timerStartedAt: number | null = null,
  players: PlayerSummary[] = PLAYERS,
): HostRoomView {
  return { role: "host", ...commonRoom(view, { deadline, timerStartedAt, players }) };
}

function playerRoom(view: DoodlePlayerView, you: PlayerId, timing: RoomTiming): PlayerRoomView {
  return { role: "player", you, ...commonRoom(view, timing) };
}

export interface DoodleBluffPreview {
  label: string;
  surface: "host" | "phone";
  view: DoodleHostView | DoodlePlayerView;
  room: HostRoomView | PlayerRoomView;
  /** The host view a no-TV phone stages alongside `view`; undefined for a shared-screen preview. */
  stage?: DoodleHostView;
  /** Taps and typing `/dev/screens` plays first, for a state that lives in the component. */
  steps?: readonly PreviewStep[];
}

/**
 * Every reveal fixture here passes a deadline and no `timerStartedAt`, and that is the whole
 * reason these screens show anything. The dev gallery freezes its clock at
 * `timerStartedAt ?? serverNow` (apps/web/src/dev/screens.ts) and the reveal resolves its own
 * beat anchor to that same `timerStartedAt`, so a fixture that sets one pins `now` and the
 * storyboard's start to the same instant and renders elapsed 0 for ever: a blank replaying
 * canvas on the TV, "the votes are in…" on every phone. Four of these previews sat on that
 * placeholder, so the layout suite measured it four times and never once measured a real
 * reveal card — including the worst case, which is the one most likely to run off the stage.
 *
 * With the deadline alone, `anchorAt` falls back to `deadline - REVEAL_MS`, which keeps the
 * frozen clock and the storyboard's start apart: REVEAL_DEADLINE is `SERVER_NOW + 1000`, so the
 * anchor lands 11s back and every reveal preview renders the settled end of its 12s moment.
 */
function hostRevealPreview(label: string, reveal: DoodleReveal): DoodleBluffPreview {
  const view = hostReveal(reveal);
  return { label, surface: "host", view, room: hostRoom(view, REVEAL_DEADLINE) };
}

/** Deadline only, no `timerStartedAt` — see `hostRevealPreview`. */
function phoneRevealPreview(label: string, you: PlayerId, view: DoodlePlayerView): DoodleBluffPreview {
  return { label, surface: "phone", view, room: playerRoom(view, you, { deadline: REVEAL_DEADLINE }) };
}

// ---------- Worst case ----------
//
// The layout suite measures these, so they carry the most punishing content the game can
// actually serve: the longest prompt any doodle-bluff pack ships, the longest house title,
// a player-written title at the action schema's cap, and a full room of players whose names
// all sit at the protocol's limit. scripts/content-stress.test.ts fails when a pack ships a
// prompt or house title longer than this, so new content re-arms these fixtures instead of
// slipping past.

/** The longest prompt in any doodle-bluff pack (packs/doodle-bluff/doodle-absurd.json). */
export const STRESS_TEXT = "an astronaut planting a flag on a giant cupcake";

/** The longest house title in any doodle-bluff pack (packs/doodle-bluff/doodle-absurd.json). */
const STRESS_HOUSE_TITLE = "pirates digging an island made of gingerbread";

/** A player-written title at TITLE_MAX_LENGTH (games/doodle-bluff/src/state.ts). */
const STRESS_PLAYER_TITLE = "a garden gnome plotting something sneaky";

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

const STRESS_AVATARS: AvatarId[] = ["star", "toast", "drop", "cloud", "cat", "ghost", "mushroom", "egg"];

const STRESS_PLAYERS: PlayerSummary[] = STRESS_NAMES.map((name, index) =>
  player(`stress-${index}`, name, STRESS_AVATARS[index] ?? "star", index === 0),
);

const STRESS_IDS: PlayerId[] = STRESS_PLAYERS.map((each) => each.id);
const [STRESS_ARTIST, ...STRESS_NON_ARTISTS] = STRESS_IDS;
const STRESS_TOTALS: Record<PlayerId, number> = Object.fromEntries(
  STRESS_PLAYERS.map((each, index) => [each.id, 2000 - index * 100]),
);

/** Seven non-artist titles at the worst case, one of them a house title nobody claimed. */
const STRESS_TITLE_TEXTS = STRESS_NON_ARTISTS.map((_, index) => (index === 0 ? STRESS_HOUSE_TITLE : STRESS_PLAYER_TITLE));

const stressHostTitle: DoodleHostView = {
  roundNumber: 3,
  roundCount: 8,
  playerIds: STRESS_IDS,
  totals: STRESS_TOTALS,
  phase: "title",
  drawnIds: STRESS_IDS,
  drawnCounts: {},
  artistId: STRESS_ARTIST ?? MAYA,
  doodle: SAMPLE_DOODLE,
  writtenIds: STRESS_NON_ARTISTS.slice(0, 4),
  votedIds: [],
  options: null,
  reveal: null,
  pointsThisRound: null,
  gallery: null,
};

const STRESS_TRUTH_OPTION = { id: "truth", text: STRESS_TEXT };
const STRESS_TITLE_OPTIONS = STRESS_NON_ARTISTS.map((id, index) => ({
  id: `title-${id}`,
  text: STRESS_TITLE_TEXTS[index] ?? STRESS_PLAYER_TITLE,
}));

const stressHostVote: DoodleHostView = {
  ...stressHostTitle,
  phase: "vote",
  writtenIds: STRESS_NON_ARTISTS,
  votedIds: STRESS_NON_ARTISTS.slice(0, 3),
  options: [STRESS_TRUTH_OPTION, ...STRESS_TITLE_OPTIONS],
};

const stressPhoneVote: DoodlePlayerView = {
  playerCount: STRESS_IDS.length,
  roundNumber: 3,
  roundCount: 8,
  totals: STRESS_TOTALS,
  phase: "vote",
  myPrompts: [],
  myStrokeCounts: {},
  myDone: {},
  drawnCount: STRESS_IDS.length,
  currentDrawingId: `${STRESS_ARTIST}:0`,
  isArtist: false,
  doodle: SAMPLE_DOODLE,
  myTitle: null,
  titleError: null,
  titledCount: STRESS_NON_ARTISTS.length,
  options: [
    { id: STRESS_TRUTH_OPTION.id, text: STRESS_TRUTH_OPTION.text, mine: false },
    ...STRESS_TITLE_OPTIONS.map((option, index) => ({ id: option.id, text: option.text, mine: index === 0 })),
  ],
  myVote: null,
  votedCount: 3,
  reveal: null,
  myPoints: null,
};

/**
 * The title screen a full room's worst case actually is: the player's own title already in,
 * so the waiting line carries the count, which is the only part of this screen that changes
 * with the size of the room. It used to sit on the writing form with `myTitle: null`, which
 * renders exactly the four-player preview — the same words, pixel for pixel — so the "8 long
 * names" in its label described content this screen never shows.
 */
const stressPhoneTitle: DoodlePlayerView = {
  ...stressPhoneVote,
  phase: "title",
  currentDrawingId: `${STRESS_ARTIST}:0`,
  myTitle: STRESS_PLAYER_TITLE,
  titledCount: 4,
  options: null,
  votedCount: 0,
};

/** Seven revealed titles: six from players named at NAME_MAX_LENGTH, one unclaimed (house). */
const STRESS_REVEALED_TITLES = STRESS_NON_ARTISTS.map((id, index) => ({
  optionId: `title-${id}`,
  text: STRESS_TITLE_TEXTS[index] ?? STRESS_PLAYER_TITLE,
  authorId: index === 0 ? null : id,
  fooledIds: index === 0 ? STRESS_NON_ARTISTS.slice(1, 4) : STRESS_NON_ARTISTS.filter((each) => each !== id).slice(0, 2),
  points: index === 0 ? 1500 : 1000,
}));

const STRESS_REVEAL: DoodleReveal = {
  artistId: STRESS_ARTIST ?? PRIYA,
  drawingId: `${STRESS_ARTIST}:0`,
  doodle: SAMPLE_DOODLE,
  truthOptionId: "truth",
  prompt: STRESS_TEXT,
  foundByIds: STRESS_NON_ARTISTS.slice(0, 4),
  titles: STRESS_REVEALED_TITLES,
  artistPoints: 1000,
};

function stressHostReveal(): DoodleHostView {
  return {
    roundNumber: 3,
    roundCount: 8,
    playerIds: STRESS_IDS,
    totals: STRESS_TOTALS,
    phase: "reveal",
    drawnIds: STRESS_IDS,
    drawnCounts: {},
    artistId: STRESS_REVEAL.artistId,
    doodle: STRESS_REVEAL.doodle,
    writtenIds: [],
    votedIds: [],
    options: null,
    reveal: STRESS_REVEAL,
    pointsThisRound: Object.fromEntries(STRESS_IDS.map((id) => [id, id === STRESS_ARTIST ? 1000 : 500])),
    gallery: null,
  };
}

const stressPhoneReveal: DoodlePlayerView = {
  playerCount: STRESS_IDS.length,
  roundNumber: 3,
  roundCount: 8,
  totals: STRESS_TOTALS,
  phase: "reveal",
  myPrompts: [],
  myStrokeCounts: {},
  myDone: {},
  drawnCount: STRESS_IDS.length,
  currentDrawingId: STRESS_REVEAL.drawingId,
  isArtist: false,
  doodle: STRESS_REVEAL.doodle,
  myTitle: null,
  titleError: null,
  titledCount: 0,
  options: null,
  myVote: "truth",
  votedCount: 0,
  reveal: STRESS_REVEAL,
  myPoints: 1000,
};

/** Eight players draw one each, half of them finished: the tile says "Done", not "Both done". */
const stressHostDraw: DoodleHostView = {
  ...stressHostTitle,
  phase: "draw",
  drawnIds: STRESS_IDS.slice(0, 4),
  drawnCounts: Object.fromEntries(STRESS_IDS.map((id, index) => [id, index < 4 ? 1 : 0])),
  dealtCounts: Object.fromEntries(STRESS_IDS.map((id) => [id, 1])),
  artistId: null,
  doodle: null,
  writtenIds: [],
};

const stressPhoneDraw: DoodlePlayerView = {
  ...stressPhoneVote,
  phase: "draw",
  myPrompts: [{ drawingId: `${STRESS_IDS[7]}:0`, prompt: STRESS_TEXT }],
  myStrokeCounts: { [`${STRESS_IDS[7]}:0`]: 0 },
  drawnCount: 4,
  currentDrawingId: null,
  doodle: null,
  titledCount: 0,
  options: null,
  votedCount: 0,
};

/** Sixteen drawings, titles at the worst-case lengths. No game deals this many now, but a room
 * saved when eight players drew two each still finishes with them (plan/0003-doodle-bluff.md,
 * "The gallery"). */
const STRESS_GALLERY = STRESS_IDS.flatMap((artistId, playerIndex) =>
  [0, 1].map((slot) => ({
    drawingId: `${artistId}:${slot}`,
    artistId,
    doodle: SAMPLE_DOODLE,
    title: (playerIndex + slot) % 2 === 0 ? STRESS_HOUSE_TITLE : STRESS_PLAYER_TITLE,
    shown: (playerIndex + slot) % 3 !== 0,
    foundByCount: (playerIndex + slot) % 3 !== 0 ? (playerIndex + slot) % 5 : null,
  })),
);

function stressHostGallery(): DoodleHostView {
  return {
    roundNumber: 8,
    roundCount: 8,
    playerIds: STRESS_IDS,
    totals: STRESS_TOTALS,
    phase: "gallery",
    drawnIds: STRESS_IDS,
    drawnCounts: {},
    artistId: null,
    doodle: null,
    writtenIds: [],
    votedIds: [],
    options: null,
    reveal: null,
    pointsThisRound: null,
    gallery: STRESS_GALLERY,
  };
}

/** What eight players end with now: one drawing each, and every one of them played. */
const fullRoomHostGallery: DoodleHostView = {
  ...stressHostGallery(),
  gallery: STRESS_IDS.map((artistId, index) => ({
    drawingId: `${artistId}:0`,
    artistId,
    doodle: SAMPLE_DOODLE,
    title: index % 2 === 0 ? STRESS_HOUSE_TITLE : STRESS_PLAYER_TITLE,
    shown: true,
    foundByCount: index,
  })),
};

/** The gallery on a phone beside a TV: the drawings ride in the player's own view. */
const phoneGallery: DoodlePlayerView = { ...phoneDraw, phase: "gallery", myPrompts: [], gallery: hostGallery.gallery };
const stressPhoneGallery: DoodlePlayerView = {
  ...stressPhoneDraw,
  phase: "gallery",
  myPrompts: [],
  gallery: fullRoomHostGallery.gallery,
};

/** Seven players all found the real title: every name on the card, and every lie a dud. */
const ALL_FOUND_REVEAL: DoodleReveal = {
  ...STRESS_REVEAL,
  foundByIds: STRESS_NON_ARTISTS,
  titles: STRESS_REVEALED_TITLES.map(({ optionId, text, authorId }) => ({ optionId, text, authorId, fooledIds: [], points: 0 })),
  artistPoints: 3500,
};

// ---------- The artboards' own room ----------
//
// Six players, one drawing each, and the drawings the artboards draw. The TV artboards point at
// these, so a screen and its design show the same moment.

const NOA = "noa";
const LEO = "leo";

const SIX_PLAYERS: PlayerSummary[] = [...PLAYERS, player(NOA, "Noa", "ghost"), player(LEO, "Leo", "cat")];
const SIX_IDS = SIX_PLAYERS.map((each) => each.id);
const SIX_BASE = {
  roundNumber: 3,
  roundCount: 6,
  playerIds: SIX_IDS,
  totals: { [PRIYA]: 4600, [MAYA]: 4300, [SAM]: 3900, [LEO]: 3600, [DOV]: 2800, [NOA]: 2100 },
};

const sixDraw: DoodleHostView = {
  ...hostDraw,
  ...SIX_BASE,
  drawnIds: [MAYA, SAM, LEO],
  drawnCounts: { [MAYA]: 1, [SAM]: 1, [LEO]: 1 },
  dealtCounts: Object.fromEntries(SIX_IDS.map((id) => [id, 1])),
};

const sixTitle: DoodleHostView = {
  ...hostTitle,
  ...SIX_BASE,
  doodle: CAT_ON_SKATEBOARD,
  writtenIds: [MAYA, DOV, SAM, NOA],
};

const SIX_OPTIONS = [
  { id: "o1", text: "a dog on a scooter" },
  { id: "o2", text: "a squirrel driving a bus" },
  { id: "o3", text: "a hamster in a shopping trolley" },
  { id: "o4", text: "a duck on a unicycle" },
  { id: "o5", text: "a cat riding a skateboard" },
  { id: "o6", text: "a possum stealing a pizza" },
];

const sixVote: DoodleHostView = {
  ...hostVote,
  ...SIX_BASE,
  doodle: CAT_ON_SKATEBOARD,
  writtenIds: [MAYA, DOV, SAM, NOA, LEO],
  votedIds: [MAYA, DOV, SAM],
  options: SIX_OPTIONS,
};

const SIX_REVEAL: DoodleReveal = {
  artistId: PRIYA,
  drawingId: `${PRIYA}:0`,
  doodle: CAT_ON_SKATEBOARD,
  truthOptionId: "o5",
  prompt: "a cat riding a skateboard",
  foundByIds: [MAYA, SAM, LEO],
  titles: [
    { optionId: "o1", text: "a dog on a scooter", authorId: DOV, fooledIds: [NOA], points: 500 },
    { optionId: "o4", text: "a duck on a unicycle", authorId: MAYA, fooledIds: [DOV], points: 500 },
    { optionId: "o2", text: "a squirrel driving a bus", authorId: LEO, fooledIds: [], points: 0 },
    { optionId: "o3", text: "a hamster in a shopping trolley", authorId: null, fooledIds: [], points: 0 },
  ],
  artistPoints: 1500,
};

const sixReveal: DoodleHostView = { ...hostReveal(SIX_REVEAL), ...SIX_BASE };

const sixGallery: DoodleHostView = {
  ...hostGallery,
  ...SIX_BASE,
  roundNumber: 6,
  gallery: [
    { drawingId: `${MAYA}:0`, artistId: MAYA, doodle: FISH_ON_BICYCLE, title: "a fish riding a bicycle", shown: true, foundByCount: 2 },
    { drawingId: `${DOV}:0`, artistId: DOV, doodle: OWL_SKATEBOARDING, title: "an owl skateboarding", shown: true, foundByCount: 4 },
    { drawingId: `${PRIYA}:0`, artistId: PRIYA, doodle: CAT_ON_SKATEBOARD, title: "a cat riding a skateboard", shown: true, foundByCount: 3 },
    { drawingId: `${SAM}:0`, artistId: SAM, doodle: DUCK_ON_UNICYCLE, title: "a duck on a unicycle", shown: true, foundByCount: 1 },
    { drawingId: `${NOA}:0`, artistId: NOA, doodle: LIZARD_SKIING, title: "a lizard skiing", shown: true, foundByCount: 0 },
    { drawingId: `${LEO}:0`, artistId: LEO, doodle: HAMSTER_IN_TROLLEY, title: "a hamster in a shopping trolley", shown: true, foundByCount: 2 },
  ],
};

function sixHost(label: string, view: DoodleHostView, deadline: number | null): DoodleBluffPreview {
  return { label, surface: "host", view, room: hostRoom(view, deadline, null, SIX_PLAYERS) };
}

const SIX_PHONE = { ...PHONE_BASE, playerCount: SIX_IDS.length, roundCount: 6, totals: SIX_BASE.totals };

const sixPhoneTitle: DoodlePlayerView = { ...phoneTitle({ doodle: CAT_ON_SKATEBOARD, titledCount: 3 }), ...SIX_PHONE };

const sixPhoneArtist: DoodlePlayerView = { ...sixPhoneTitle, isArtist: true };

const sixPhoneVote: DoodlePlayerView = {
  ...sixPhoneTitle,
  phase: "vote",
  titledCount: 5,
  options: SIX_OPTIONS.map(({ id, text }) => ({ id, text, mine: id === "o4" })),
};

interface SixPhoneState {
  you: PlayerId;
  deadline: number;
  steps?: readonly PreviewStep[];
}

function sixPhone(label: string, view: DoodlePlayerView, { you, deadline, steps }: SixPhoneState): DoodleBluffPreview {
  return { label, surface: "phone", view, room: playerRoom(view, you, { deadline, players: SIX_PLAYERS }), steps };
}

// ---------- Final round ----------
//
// The last drawing pays double, and the badge that says so takes room in every header. The
// tightest screens again, so the layout suite measures the badge there. Ten rounds, the most a
// room plays, for the widest "Drawing 10 of 10".

const FINAL = { roundNumber: 10, roundCount: 10, pointsMultiplier: 2 };

/** A reveal as the rules freeze it in the final round: every award doubled. */
function doubledReveal(reveal: DoodleReveal): DoodleReveal {
  return {
    ...reveal,
    artistPoints: reveal.artistPoints * 2,
    titles: reveal.titles.map((title) => ({ ...title, points: title.points * 2 })),
  };
}

const finalHostReveal: DoodleHostView = { ...hostReveal(doubledReveal(FOUND_REVEAL)), ...FINAL };
const finalPhoneReveal: DoodlePlayerView = {
  ...phoneReveal(doubledReveal(FOUND_REVEAL), false, "o1", 2000),
  ...FINAL,
};
const finalPhoneTitle: DoodlePlayerView = { ...phoneTitle({}), ...FINAL };
const finalStressHostTitle: DoodleHostView = { ...stressHostTitle, ...FINAL };
const finalStressHostReveal: DoodleHostView = {
  ...stressHostReveal(),
  ...FINAL,
  reveal: doubledReveal(STRESS_REVEAL),
};
const finalStressPhoneVote: DoodlePlayerView = { ...stressPhoneVote, ...FINAL };

// ---------- Artist's Pick ----------

/** Priya's drawing is up: she picks a favourite from the fakes while the others vote. */
const phoneArtistPick: DoodlePlayerView = {
  ...phoneVoteSelecting,
  isArtist: true,
  options: (hostVote.options ?? []).map(({ id, text }) => ({ id, text, mine: false })),
  artistPick: { options: (hostVote.options ?? []).slice(1), pickedId: null },
};
const phoneArtistPicked: DoodlePlayerView = {
  ...phoneArtistPick,
  artistPick: { options: (hostVote.options ?? []).slice(1), pickedId: "o2" },
};
const stressPhoneArtistPick: DoodlePlayerView = {
  ...stressPhoneVote,
  isArtist: true,
  artistPick: { options: STRESS_TITLE_OPTIONS, pickedId: null },
};
const stressPhoneArtistPicked: DoodlePlayerView = {
  ...stressPhoneArtistPick,
  artistPick: { options: STRESS_TITLE_OPTIONS, pickedId: STRESS_TITLE_OPTIONS[0]?.id ?? null },
};

const PICKED_REVEAL: DoodleReveal = {
  ...FOUND_REVEAL,
  titles: [
    { optionId: "o2", text: "a cat riding a skateboard", authorId: DOV, fooledIds: [], points: 0, picked: true },
    { optionId: "o3", text: "a duck on a unicycle", authorId: null, fooledIds: [], points: 0 },
  ],
};

/** The stamp on the fullest row there is: a full-length title that caught all six it could. */
const STRESS_PICKED_ID = STRESS_NON_ARTISTS[6] ?? DOV;
const STRESS_PICKED_REVEAL: DoodleReveal = {
  ...STRESS_REVEAL,
  foundByIds: [],
  artistPoints: 0,
  titles: STRESS_REVEALED_TITLES.map(({ optionId, text, authorId }) => {
    if (authorId !== STRESS_PICKED_ID) return { optionId, text, authorId, fooledIds: [], points: 0 };
    return { optionId, text, authorId, fooledIds: STRESS_NON_ARTISTS.slice(0, 6), points: 6000, picked: true };
  }),
};
const stressPickedHostReveal: DoodleHostView = { ...stressHostReveal(), ...FINAL, reveal: STRESS_PICKED_REVEAL };
const stressPickedPhoneReveal: DoodlePlayerView = {
  ...stressPhoneReveal,
  ...FINAL,
  myVote: null,
  myPoints: 6000,
  reveal: STRESS_PICKED_REVEAL,
};

export const doodleBluffPreviews: DoodleBluffPreview[] = [
  { label: "Host: draw", surface: "host", view: hostDraw, room: hostRoom(hostDraw, DRAW_DEADLINE) },
  { label: "Host: title", surface: "host", view: hostTitle, room: hostRoom(hostTitle, TITLE_DEADLINE) },
  { label: "Host: vote", surface: "host", view: hostVote, room: hostRoom(hostVote, VOTE_DEADLINE) },
  hostRevealPreview("Host: reveal found", FOUND_REVEAL),
  hostRevealPreview("Host: reveal nobody found it", NOBODY_FOUND_REVEAL),
  { label: "Host: gallery", surface: "host", view: hostGallery, room: hostRoom(hostGallery, null) },
  { label: "Phone: Dov drawing", surface: "phone", view: phoneDraw, room: playerRoom(phoneDraw, DOV, { deadline: DRAW_DEADLINE }) },
  {
    label: "Phone: Priya sit tight (artist)",
    surface: "phone",
    view: phoneTitle({ isArtist: true }),
    room: playerRoom(phoneTitle({ isArtist: true }), PRIYA, { deadline: TITLE_DEADLINE }),
  },
  {
    label: "Phone: Maya writing a title",
    surface: "phone",
    view: phoneTitle({}),
    room: playerRoom(phoneTitle({}), MAYA, { deadline: TITLE_DEADLINE }),
  },
  {
    label: "Phone: Dov title rejected (truth)",
    surface: "phone",
    view: phoneTitle({ titleError: "truth" }),
    room: playerRoom(phoneTitle({ titleError: "truth" }), DOV, { deadline: TITLE_DEADLINE }),
  },
  {
    label: "Phone: Maya voting",
    surface: "phone",
    view: phoneVoteSelecting,
    room: playerRoom(phoneVoteSelecting, MAYA, { deadline: VOTE_DEADLINE }),
  },
  phoneRevealPreview("Phone: Maya found it", MAYA, phoneReveal(FOUND_REVEAL, false, "o1", 1000)),
  phoneRevealPreview("Phone: Dov fooled nobody", DOV, phoneReveal(FOUND_REVEAL, false, "o2", 0)),
  phoneRevealPreview("Phone: Priya artist, found", PRIYA, phoneReveal(FOUND_REVEAL, true, null, 1000)),
  phoneRevealPreview("Phone: Priya artist, nobody found it", PRIYA, phoneReveal(NOBODY_FOUND_REVEAL, true, null, 0)),
  {
    label: "Phone (no-TV): Maya voting",
    surface: "phone",
    view: phoneVoteSelecting,
    room: playerRoom(phoneVoteSelecting, MAYA, { deadline: VOTE_DEADLINE, stage: hostVote }),
    stage: hostVote,
  },
  {
    label: "Phone (no-TV): Maya reveal settled",
    surface: "phone",
    view: phoneReveal(FOUND_REVEAL, false, "o1", 1000),
    room: playerRoom(phoneReveal(FOUND_REVEAL, false, "o1", 1000), MAYA, {
      // Deadline only, no `timerStartedAt` — see the comment on `hostRevealPreview`.
      deadline: REVEAL_DEADLINE,
      stage: hostReveal(FOUND_REVEAL),
    }),
    stage: hostReveal(FOUND_REVEAL),
  },
  {
    label: "Phone (no-TV): gallery",
    surface: "phone",
    view: { ...phoneDraw, phase: "gallery" },
    room: playerRoom({ ...phoneDraw, phase: "gallery" }, MAYA, { deadline: GALLERY_DEADLINE, stage: hostGallery }),
    stage: hostGallery,
  },
  {
    label: "Host: worst case, title (long prompt, 8 long names)",
    surface: "host",
    view: stressHostTitle,
    room: hostRoom(stressHostTitle, TITLE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, vote (8 long options)",
    surface: "host",
    view: stressHostVote,
    room: hostRoom(stressHostVote, VOTE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal (7 long titles, house title)",
    surface: "host",
    view: stressHostReveal(),
    room: hostRoom(stressHostReveal(), REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, gallery (16 drawings, long titles)",
    surface: "host",
    view: stressHostGallery(),
    room: hostRoom(stressHostGallery(), null, null, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, title locked in (8 players)",
    surface: "phone",
    view: stressPhoneTitle,
    room: playerRoom(stressPhoneTitle, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: TITLE_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, voting (8 long options)",
    surface: "phone",
    view: stressPhoneVote,
    room: playerRoom(stressPhoneVote, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: VOTE_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: worst case, reveal (long prompt and titles)",
    surface: "phone",
    view: stressPhoneReveal,
    room: playerRoom(stressPhoneReveal, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: REVEAL_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone (no-TV): worst case, reveal (7 long titles, house title)",
    surface: "phone",
    view: stressPhoneReveal,
    room: playerRoom(stressPhoneReveal, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: REVEAL_DEADLINE,
      stage: stressHostReveal(),
      players: STRESS_PLAYERS,
    }),
    stage: stressHostReveal(),
  },
  {
    label: "Phone (no-TV): worst case, gallery (16 drawings, long titles)",
    surface: "phone",
    view: { ...stressPhoneVote, phase: "gallery" },
    room: playerRoom({ ...stressPhoneVote, phase: "gallery" }, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: GALLERY_DEADLINE,
      stage: stressHostGallery(),
      players: STRESS_PLAYERS,
    }),
    stage: stressHostGallery(),
  },
  // Appended, not slotted in beside their shared-screen twins: a preview's id is its index, so
  // inserting one renumbers every screen after it and orphans anything that cites an id.
  {
    label: "Phone (no-TV): Dov drawing",
    surface: "phone",
    view: phoneDraw,
    room: playerRoom(phoneDraw, DOV, { deadline: DRAW_DEADLINE, stage: hostDraw }),
    stage: hostDraw,
  },
  {
    label: "Phone (no-TV): worst case, title locked in (8 long names)",
    surface: "phone",
    view: stressPhoneTitle,
    room: playerRoom(stressPhoneTitle, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: TITLE_DEADLINE,
      stage: stressHostTitle,
      players: STRESS_PLAYERS,
    }),
    stage: stressHostTitle,
  },
  {
    label: "Host: worst case, draw (one drawing each, 8 long names)",
    surface: "host",
    view: stressHostDraw,
    room: hostRoom(stressHostDraw, DRAW_SINGLE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, drawing the only prompt (8 players)",
    surface: "phone",
    view: stressPhoneDraw,
    room: playerRoom(stressPhoneDraw, STRESS_IDS[7] ?? MAYA, { deadline: DRAW_SINGLE_DEADLINE, players: STRESS_PLAYERS }),
  },
  {
    label: "Phone (no-TV): worst case, drawing the only prompt (8 players)",
    surface: "phone",
    view: stressPhoneDraw,
    room: playerRoom(stressPhoneDraw, STRESS_IDS[7] ?? MAYA, {
      deadline: DRAW_SINGLE_DEADLINE,
      stage: stressHostDraw,
      players: STRESS_PLAYERS,
    }),
    stage: stressHostDraw,
  },
  {
    label: "Host: worst case, gallery (8 players, one drawing each)",
    surface: "host",
    view: fullRoomHostGallery,
    room: hostRoom(fullRoomHostGallery, null, null, STRESS_PLAYERS),
  },
  {
    label: "Phone (no-TV): worst case, gallery (8 players, one drawing each)",
    surface: "phone",
    view: { ...stressPhoneVote, phase: "gallery" },
    room: playerRoom({ ...stressPhoneVote, phase: "gallery" }, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: GALLERY_DEADLINE,
      stage: fullRoomHostGallery,
      players: STRESS_PLAYERS,
    }),
    stage: fullRoomHostGallery,
  },
  {
    label: "Phone: gallery",
    surface: "phone",
    view: phoneGallery,
    room: playerRoom(phoneGallery, DOV, { deadline: GALLERY_DEADLINE }),
  },
  {
    label: "Phone: worst case, gallery (8 players, one drawing each)",
    surface: "phone",
    view: stressPhoneGallery,
    room: playerRoom(stressPhoneGallery, STRESS_IDS[7] ?? MAYA, { deadline: GALLERY_DEADLINE, players: STRESS_PLAYERS }),
  },
  sixHost("Host: draw, one drawing each (6 players)", sixDraw, DRAW_SINGLE_DEADLINE),
  sixHost("Host: title, still inking (6 players)", sixTitle, INKING_DEADLINE),
  sixHost("Host: vote (6 players)", sixVote, VOTE_DEADLINE),
  sixHost("Host: reveal found (6 players)", sixReveal, REVEAL_DEADLINE),
  sixHost("Host: gallery (6 players, one drawing each)", sixGallery, null),
  {
    label: "Host: worst case, reveal with every lie landed and the truth still hidden",
    surface: "host",
    view: stressHostReveal(),
    room: hostRoom(stressHostReveal(), LIES_LANDED_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, reveal everyone found (7 long names, no lie worked)",
    surface: "host",
    view: { ...stressHostReveal(), reveal: ALL_FOUND_REVEAL },
    room: hostRoom({ ...stressHostReveal(), reveal: ALL_FOUND_REVEAL }, REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  sixPhone("Phone: Priya's drawing is being titled (6 players)", sixPhoneArtist, { you: PRIYA, deadline: TITLE_DEADLINE }),
  sixPhone("Phone: Maya typed a title (6 players)", sixPhoneTitle, { you: MAYA, deadline: TITLE_DEADLINE, steps: [{ type: "a duck on a unicycle" }] }),
  sixPhone("Phone: Maya picked a title (6 players)", sixPhoneVote, { you: MAYA, deadline: VOTE_DEADLINE, steps: [{ press: "button", text: "a hamster in a shopping trolley" }] }),
  {
    label: "Host: final round, reveal",
    surface: "host",
    view: finalHostReveal,
    room: hostRoom(finalHostReveal, REVEAL_DEADLINE),
  },
  {
    label: "Phone: final round, Maya writing a title",
    surface: "phone",
    view: finalPhoneTitle,
    room: playerRoom(finalPhoneTitle, MAYA, { deadline: TITLE_DEADLINE }),
  },
  {
    label: "Phone (no-TV): final round, Maya reveal settled",
    surface: "phone",
    view: finalPhoneReveal,
    room: playerRoom(finalPhoneReveal, MAYA, { deadline: REVEAL_DEADLINE, stage: finalHostReveal }),
    stage: finalHostReveal,
  },
  {
    label: "Host: worst case, final round, title (long prompt, 8 long names)",
    surface: "host",
    view: finalStressHostTitle,
    room: hostRoom(finalStressHostTitle, TITLE_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Host: worst case, final round, reveal (7 long titles, house title)",
    surface: "host",
    view: finalStressHostReveal,
    room: hostRoom(finalStressHostReveal, REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, final round, voting (8 long options)",
    surface: "phone",
    view: finalStressPhoneVote,
    room: playerRoom(finalStressPhoneVote, STRESS_NON_ARTISTS[0] ?? MAYA, {
      deadline: VOTE_DEADLINE,
      players: STRESS_PLAYERS,
    }),
  },
  {
    label: "Phone: Priya picking a favourite (artist)",
    surface: "phone",
    view: phoneArtistPick,
    room: playerRoom(phoneArtistPick, PRIYA, { deadline: VOTE_DEADLINE }),
  },
  {
    label: "Phone: Priya locked a favourite in (artist)",
    surface: "phone",
    view: phoneArtistPicked,
    room: playerRoom(phoneArtistPicked, PRIYA, { deadline: VOTE_DEADLINE }),
  },
  {
    label: "Phone (no-TV): Priya picking a favourite (artist)",
    surface: "phone",
    view: phoneArtistPick,
    room: playerRoom(phoneArtistPick, PRIYA, { deadline: VOTE_DEADLINE, stage: hostVote }),
    stage: hostVote,
  },
  {
    label: "Phone (no-TV): Priya locked a favourite in (artist)",
    surface: "phone",
    view: phoneArtistPicked,
    room: playerRoom(phoneArtistPicked, PRIYA, { deadline: VOTE_DEADLINE, stage: hostVote }),
    stage: hostVote,
  },
  hostRevealPreview("Host: reveal, Artist's Pick", PICKED_REVEAL),
  phoneRevealPreview("Phone: Dov fooled nobody, but is the Artist's Pick", DOV, phoneReveal(PICKED_REVEAL, false, "o3", 0)),
  {
    label: "Phone (no-TV): reveal, Artist's Pick",
    surface: "phone",
    view: phoneReveal(PICKED_REVEAL, false, "o1", 1000),
    room: playerRoom(phoneReveal(PICKED_REVEAL, false, "o1", 1000), MAYA, {
      deadline: REVEAL_DEADLINE,
      stage: hostReveal(PICKED_REVEAL),
    }),
    stage: hostReveal(PICKED_REVEAL),
  },
  {
    label: "Phone: worst case, artist picking a favourite (7 long fakes)",
    surface: "phone",
    view: stressPhoneArtistPick,
    room: playerRoom(stressPhoneArtistPick, STRESS_ARTIST ?? PRIYA, { deadline: VOTE_DEADLINE, players: STRESS_PLAYERS }),
  },
  {
    label: "Phone (no-TV): worst case, artist locked a favourite in (8 players)",
    surface: "phone",
    view: stressPhoneArtistPicked,
    room: playerRoom(stressPhoneArtistPicked, STRESS_ARTIST ?? PRIYA, {
      deadline: VOTE_DEADLINE,
      stage: stressHostVote,
      players: STRESS_PLAYERS,
    }),
    stage: stressHostVote,
  },
  {
    label: "Host: worst case, final round, reveal, Artist's Pick fooled everyone (7 long titles)",
    surface: "host",
    view: stressPickedHostReveal,
    room: hostRoom(stressPickedHostReveal, REVEAL_DEADLINE, null, STRESS_PLAYERS),
  },
  {
    label: "Phone: worst case, final round, reveal, their title is the Artist's Pick",
    surface: "phone",
    view: stressPickedPhoneReveal,
    room: playerRoom(stressPickedPhoneReveal, STRESS_PICKED_ID, { deadline: REVEAL_DEADLINE, players: STRESS_PLAYERS }),
  },
  {
    label: "Phone (no-TV): worst case, final round, reveal, Artist's Pick fooled everyone (7 long titles)",
    surface: "phone",
    view: stressPickedPhoneReveal,
    room: playerRoom(stressPickedPhoneReveal, STRESS_PICKED_ID, {
      deadline: REVEAL_DEADLINE,
      stage: stressPickedHostReveal,
      players: STRESS_PLAYERS,
    }),
    stage: stressPickedHostReveal,
  },
];

/** The reveal and gallery previews `/dev/moments` replays, each with the phones watching it. */
export const doodleBluffMoments: PreviewMoment[] = [
  {
    host: "Host: reveal found",
    chip: "found",
    durationMs: REVEAL_MS,
    phones: ["Phone: Maya found it", "Phone: Dov fooled nobody", "Phone: Priya artist, found"],
    noTvPhones: ["Phone (no-TV): Maya reveal settled"],
  },
  {
    host: "Host: reveal nobody found it",
    chip: "nobody found it",
    durationMs: REVEAL_MS,
    phones: ["Phone: Priya artist, nobody found it"],
    noTvPhones: [],
  },
  {
    host: "Host: gallery",
    chip: "gallery",
    durationMs: GALLERY_MS,
    phones: ["Phone: gallery"],
    noTvPhones: ["Phone (no-TV): gallery"],
  },
];
