// Sample Sketch Phone screens for the dev gallery, the design map and UI tests, driven off a
// fixed server clock. Every view is built by the real view builders from a real `setup()` state,
// so a preview can never show something the game itself could not.
import type { AvatarId, HostRoomView, PlayerId, PlayerRoomView, PlayerSummary } from "@opg/protocol";
import { DEFAULT_ROOM_OPTIONS } from "@opg/protocol";
import type { DrawingPromptContent, GameContext } from "@opg/sdk";
import { createRng, type Doodle } from "@opg/sdk";
import { buildHostView, buildPlayerView } from "../views";
import { chainLinks } from "../rules";
import { setup } from "../index";
import {
  isReactPhase,
  DESCRIBE_MS,
  DRAW_MS,
  FAVOURITE_MS,
  PRESENT_MS,
  dealRounds,
  VOTE_MS,
  WRITE_MS,
  type ChainLink,
  type SketchHostView,
  type SketchPlayerView,
  type SketchState,
} from "../state";
import type { PreviewStep } from "@opg/ui";
import { SQUIGGLE_DOODLE } from "./PhoneDraw";
import { CAT_ON_SKATEBOARD, FLYING_WAFFLE, PIG_ON_PANCAKE } from "./sample-doodles";

const SERVER_NOW = 1735689600000;
const MAYA = "maya";
const DOV = "dov";
const PRIYA = "priya";
const SAM = "sam";
const NOA = "noa";
const LEO = "leo";
const CHRISTABELLE = "christabelle";
const WILHELMINA = "wilhelmina";

function player(id: PlayerId, name: string, avatar: AvatarId, crowns = 0): PlayerSummary {
  return { id, name, avatar, connected: true, isVip: id === MAYA, crowns, waitingForNextGame: false };
}

const PLAYERS: PlayerSummary[] = [
  player(MAYA, "Maya", "star"),
  player(DOV, "Dov", "toast", 2),
  player(PRIYA, "Priya", "drop", 1),
  player(SAM, "Sam", "cloud"),
  player(NOA, "Noa", "cat"),
  player(LEO, "Leo", "mushroom"),
  player(CHRISTABELLE, "Christabelle", "robot"),
  player(WILHELMINA, "Wilhelmina A", "ghost"),
];

/** The longest words any link can carry, so the host and phone layouts are measured at their worst. */
export const STRESS_TEXT = "a cat riding a skateboard while the moon watches";

/** The room's drawing prompts, so the write screen's phrase chips are the packs' own words. */
const PROMPTS = [
  "a pig surfing on a pancake",
  "sunrise over a flying waffle",
  "a cat on a skateboard",
  "a pigeon on the bus",
  "grandma at a rave",
  "the last slice of pizza",
  "two ducks in a trench coat",
  "a very confused ghost",
];

const CONTENT: DrawingPromptContent = {
  kind: "drawing-prompts",
  items: [
    ...PROMPTS.map((prompt, index) => ({ id: `prompt-${index}`, prompt, houseTitles: [] })),
    // The longest phrase a chip can carry, measured with the longest words link.
    { id: "stress", prompt: STRESS_TEXT, houseTitles: [] },
  ],
};

/**
 * What each step of every sample chain holds, so a drawing on screen is a drawing of the words
 * before it. These are the design's own phrases and doodles.
 */
const SAMPLE_WORDS = [
  "a cat riding a skateboard",
  "a pig surfing on a pancake",
  "sunrise over a flying waffle",
  "breakfast is attacking the town",
];
const SAMPLE_DOODLES = [CAT_ON_SKATEBOARD, PIG_ON_PANCAKE, FLYING_WAFFLE];

function ctx(): GameContext<DrawingPromptContent> {
  return {
    players: PLAYERS.map((each) => ({ id: each.id, name: each.name, avatar: each.avatar })),
    connectedIds: PLAYERS.map((each) => each.id),
    rng: createRng(12),
    now: SERVER_NOW,
    content: CONTENT,
  };
}

function fill(link: ChainLink): ChainLink {
  const pair = Math.floor(link.step / 2);
  if (link.kind === "drawing") return { ...link, done: true, doodle: SAMPLE_DOODLES[pair] ?? SQUIGGLE_DOODLE };
  return { ...link, done: true, text: SAMPLE_WORDS[pair] ?? STRESS_TEXT };
}

/** The same round with the longest words the packs ship in every words link. */
function stressed(state: SketchState): SketchState {
  const links = Object.fromEntries(
    Object.entries(state.links).map(([id, link]) => [id, link.text === "" ? link : { ...link, text: STRESS_TEXT }]),
  );
  return { ...state, links };
}

/** How long the fixture says each phase lasts, mirroring the game's own constants. */
function durationOf(phase: SketchState["phase"]): number {
  switch (phase) {
    case "write":
      return WRITE_MS;
    case "draw":
      return DRAW_MS;
    case "describe":
      return DESCRIBE_MS;
    case "replay":
      return PRESENT_MS;
    case "vote":
      return VOTE_MS;
    case "favourite":
      return FAVOURITE_MS;
    default:
      return 0;
  }
}

/** Fills every link up to `upto` steps of the chain (0 = the seed only), leaving the rest open. */
function stateAt(phase: SketchState["phase"], upto: number): SketchState {
  const base = setup(ctx());
  const links: Record<string, ChainLink> = {};
  for (const [id, link] of Object.entries(base.links)) links[id] = link.step < upto ? fill(link) : link;
  const deadline = SERVER_NOW + durationOf(phase);
  return {
    ...base,
    links,
    phase,
    // Chain 2 first, so the design's "Chain 1 of 8 · Priya's chain" has an owner.
    replayOrder: [2, 0, 1, 3, 4, 5, 6, 7],
    replayPos: 0,
    deadline,
    round: Math.min(upto, dealRounds(base) - 1),
  };
}

function votesFor(state: SketchState, chain: number): SketchState {
  const links = chainLinks(state, chain);
  const voters: Record<string, PlayerId[]> = {};
  // The first link is a seed with nothing before it, so the favourite goes to the drawing at
  // step 1: that is the case where the host credits the words the drawing came from. 1, 2 and 4
  // votes also put every plural form of `votes` on a screen.
  const votersByLink = [
    [CHRISTABELLE],
    [PRIYA, SAM, NOA, LEO],
    [DOV, MAYA],
  ];
  links.forEach((link, index) => {
    voters[link.id] = votersByLink[index] ?? [];
  });
  return { ...state, voters };
}

/** The same round, with `voter` already locked in on somebody else's link. */
function votedBy(state: SketchState, voter: PlayerId): SketchState {
  const target = Object.values(state.links).find(
    (link) => link.chain === 2 && link.done && link.authorId !== voter,
  );
  if (target === undefined) return state;
  const voters = state.voters[target.id] ?? [];
  return {
    ...state,
    voters: { ...state.voters, [target.id]: [...voters, voter] },
    votes: { ...state.votes, [voter]: target.id },
  };
}

/** Every link of the chain filled: the deal's own length, one short of this even table. */
const FULL_CHAIN = dealRounds(setup(ctx()));

const WRITE = stateAt("write", 0);
const DRAW = stateAt("draw", 1);
const DESCRIBE = stateAt("describe", 2);
/** The last round dealt: nobody works on these words after it. */
const DESCRIBE_LAST = stateAt("describe", FULL_CHAIN - 1);
const REPLAY = { ...stateAt("replay", FULL_CHAIN), revealed: 4 };
const VOTE = votesFor(stateAt("vote", FULL_CHAIN), 2);
const FAVOURITE = votesFor(stateAt("favourite", FULL_CHAIN), 2);
/** Sam has already voted: the lock-in footer reads "Picked" instead of the button. */
const VOTED = votedBy(VOTE, SAM);
/** The draw round with the links of `authors` handed in, so `SentStage` sees a known wait. */
function sentAfter(state: SketchState, step: number, authors: readonly PlayerId[]): SketchState {
  const links = Object.fromEntries(
    Object.entries(state.links).map(([id, link]) => [
      id,
      link.step === step && authors.includes(link.authorId) ? fill(link) : link,
    ]),
  );
  return { ...state, links };
}

const ALL_IDS = PLAYERS.map((each) => each.id);
const SENT = sentAfter(DRAW, 1, [MAYA]);
const SENT_ONE = sentAfter(DRAW, 1, ALL_IDS.filter((id) => id !== LEO));
const SENT_TWO = sentAfter(DRAW, 1, ALL_IDS.filter((id) => id !== LEO && id !== NOA));
const SENT_LAST = sentAfter(DESCRIBE_LAST, FULL_CHAIN - 1, [MAYA]);
const SENT_WORDS = sentAfter(WRITE, 0, [MAYA]);
/** Sam pulled in mid-round: no link of his own for this step, so his phone shows the waiting card. */
const NO_LINK = {
  ...DRAW,
  links: Object.fromEntries(Object.entries(DRAW.links).filter(([, link]) => !(link.authorId === SAM && link.step === 1))),
};

/** Everyone but `working` has handed in their link for the round `state` is in. */
function allSentBut(state: SketchState, working: readonly PlayerId[]): SketchState {
  return sentAfter(state, state.round, ALL_IDS.filter((id) => !working.includes(id)));
}

/** The design's own moments, each part-way through its phase. */
const WRITE_HALFWAY = allSentBut(WRITE, [DOV, NOA, CHRISTABELLE]);
const DRAW_FOURTH = stateAt("draw", 3);
const DRAW_HALFWAY = allSentBut(DRAW_FOURTH, [PRIYA, CHRISTABELLE, WILHELMINA]);
const DRAW_STILL_ON = allSentBut(DRAW_FOURTH, [SAM, CHRISTABELLE, WILHELMINA]);
const DESCRIBE_FIFTH = stateAt("describe", 4);
/** Priya is dealt the packs' longest phrase, so her write screen has the tallest chips. */
const WRITE_LONGEST = allSentBut(WRITE, [DOV, PRIYA, NOA]);
/** Maya is handed Wilhelmina's drawing, the longest name a label can carry. */
const DESCRIBE_LONGEST = allSentBut(DESCRIBE_LAST, [MAYA, SAM, CHRISTABELLE]);

/** Only `voters` have voted, each for the first link that isn't theirs. */
function voting(state: SketchState, voters: readonly PlayerId[]): SketchState {
  return voters.reduce(votedBy, { ...state, voters: {}, votes: {} });
}
const VOTE_HALFWAY = voting(VOTE, [MAYA, DOV, PRIYA, LEO, WILHELMINA]);

/** A vote that words won, so the favourite is a phrase rather than a drawing. */
const WORDS_FAVOURITE = stressed({
  ...stateAt("favourite", FULL_CHAIN),
  voters: { c2s2: [MAYA, DOV, SAM, LEO, CHRISTABELLE, WILHELMINA], c2s1: [PRIYA], c2s4: [NOA] },
});

interface RoomTiming {
  deadline: number | null;
  timerStartedAt?: number | null;
  /** The host view a no-TV phone stages, or null for a shared-screen room. */
  stage?: SketchHostView | null;
}

function commonRoom(view: SketchHostView | SketchPlayerView, timing: RoomTiming): Omit<HostRoomView, "role"> {
  const { deadline, timerStartedAt = null, stage = null } = timing;
  return {
    code: "BKTZ",
    sharedScreen: stage === null,
    hostConnected: stage === null,
    phase: "in-game",
    lobbyScreen: "join",
    players: PLAYERS,
    vipId: MAYA,
    locked: false,
    games: [],
    selectedGameId: "sketch-phone",
    packs: [],
    lastResult: null,
    game: { id: "sketch-phone", canReact: isReactPhase(view.phase), view, deadline, timerStartedAt, stage },
    serverNow: SERVER_NOW,
    contentLanguage: "en",
    options: DEFAULT_ROOM_OPTIONS,
  };
}

function hostRoom(state: SketchState) {
  const view = buildHostView(state);
  const room: HostRoomView = { role: "host", ...commonRoom(view, { deadline: state.deadline }) };
  return { view, room };
}

function phoneRoom(state: SketchState, you: PlayerId, noTv = false) {
  const view = buildPlayerView(state, you);
  const stage = noTv ? buildHostView(state) : null;
  const room: PlayerRoomView = {
    role: "player",
    you,
    ...commonRoom(view, { deadline: state.deadline, stage }),
  };
  return { view, room };
}

/**
 * The clock at 0:00 on a link nobody handed in. A phone finds the drawing in its own copy of the
 * page, which the gallery has none of, so the fixture says what is on it.
 */
function ranOut(state: SketchState, you: PlayerId, myDoodle: Doodle | null) {
  const { view, room } = phoneRoom({ ...state, deadline: SERVER_NOW }, you);
  return { room, view: { ...view, myDoodle } };
}

export interface SketchHostPreview {
  label: string;
  surface: "host";
  room: HostRoomView;
  view: SketchHostView;
}

export interface SketchPlayerPreview {
  label: string;
  surface: "phone";
  room: PlayerRoomView;
  view: SketchPlayerView;
  /** Taps and typing the gallery plays first, for a state that lives in the phone alone. */
  steps?: readonly PreviewStep[];
}

export type SketchPhonePreview = SketchHostPreview | SketchPlayerPreview;

function hostPreview(label: string, state: SketchState): SketchHostPreview {
  const { view, room } = hostRoom(state);
  return { label, surface: "host", view, room };
}

function phonePreview(label: string, state: SketchState, you: PlayerId, noTv = false): SketchPlayerPreview {
  const { view, room } = phoneRoom(state, you, noTv);
  return { label, surface: "phone", view, room };
}

/** The presenter of the replay at `revealed` links: the chain's owner. */
const PRESENTER = buildHostView(REPLAY).ownerId ?? PRIYA;
const WATCHER = PLAYERS.map((each) => each.id).find((id) => id !== PRESENTER) ?? SAM;

const PICK_LEO: readonly PreviewStep[] = [{ press: "button", text: "Leo" }];

export const sketchPhonePreviews: SketchPhonePreview[] = [
  hostPreview("Host: write", WRITE),
  hostPreview("Host: passing round", DRAW),
  hostPreview("Host: passing round, two done", SENT_TWO),
  hostPreview("Host: replay", REPLAY),
  hostPreview("Host: describing", stateAt("describe", 2)),
  hostPreview("Host: vote", VOTE),
  hostPreview("Host: favourite", FAVOURITE),
  hostPreview("Host: favourite, no votes", stateAt("favourite", FULL_CHAIN)),
  phonePreview("Phone: Maya writing", WRITE, MAYA),
  phonePreview("Phone: Sam drawing", DRAW, SAM),
  phonePreview("Phone: Noa describing", DESCRIBE, NOA),
  phonePreview("Phone: Maya sent", SENT, MAYA),
  phonePreview("Phone: Maya sent, one player left", SENT_ONE, MAYA),
  phonePreview("Phone: Maya sent, two players left", SENT_TWO, MAYA),
  phonePreview("Phone: Maya sent the first line", SENT_WORDS, MAYA),
  phonePreview("Phone: Sam pulled in, nothing to draw", NO_LINK, SAM),
  phonePreview("Phone: Priya presenting", REPLAY, PRESENTER),
  phonePreview("Phone: Sam watching", REPLAY, WATCHER),
  phonePreview("Phone: Sam voting", VOTE, SAM),
  phonePreview("Phone: Sam has voted", VOTED, SAM),
  phonePreview("Phone: Priya favourite", FAVOURITE, PRIYA),
  phonePreview("Phone: Sam favourite", FAVOURITE, SAM),
  phonePreview("Phone: Noa describing the last link", DESCRIBE_LAST, NOA),
  phonePreview("Phone: Maya sent the last link", SENT_LAST, MAYA),
  phonePreview("Phone (no-TV): Sam drawing", DRAW, SAM, true),
  phonePreview("Phone (no-TV): Priya presenting", REPLAY, PRESENTER, true),
  phonePreview("Phone (no-TV): Sam watching", REPLAY, WATCHER, true),
  phonePreview("Phone (no-TV): Sam voting", VOTE, SAM, true),
  phonePreview("Phone (no-TV): Priya favourite", FAVOURITE, PRIYA, true),
  // The moments the artboards draw, then the longest words at every size of screen.
  hostPreview("Host: write, five done", WRITE_HALFWAY),
  hostPreview("Host: round 4, five done", DRAW_HALFWAY),
  hostPreview("Host: vote, five voted", VOTE_HALFWAY),
  hostPreview("Host: replay, longest words", stressed(REPLAY)),
  hostPreview("Host: vote, longest words", stressed(VOTE)),
  hostPreview("Host: favourite, longest words", WORDS_FAVOURITE),
  phonePreview("Phone: Sam drawing round 4", DRAW_STILL_ON, SAM),
  phonePreview("Phone: Maya sent round 4", DRAW_HALFWAY, MAYA),
  { label: "Phone: Maya ran out of time drawing", surface: "phone", ...ranOut(DRAW_FOURTH, MAYA, PIG_ON_PANCAKE) },
  { label: "Phone: Noa ran out of time on the last words", surface: "phone", ...ranOut(DESCRIBE_LAST, NOA, null) },
  phonePreview("Phone: Sam drawing the longest words", stressed(DRAW), SAM),
  phonePreview("Phone: Sam voting, longest words", stressed(VOTE), SAM),
  phonePreview("Phone (no-TV): Sam drawing round 4", DRAW_STILL_ON, SAM, true),
  phonePreview("Phone (no-TV): Sam drawing the longest words", stressed(DRAW_STILL_ON), SAM, true),
  phonePreview("Phone (no-TV): Priya presenting the longest words", { ...stressed(REPLAY), revealed: 7 }, PRESENTER, true),
  phonePreview("Phone (no-TV): Sam favourite, longest words", WORDS_FAVOURITE, SAM, true),
  phonePreview("Phone (no-TV): Noa favourite", FAVOURITE, NOA, true),
  {
    ...phonePreview("Phone: Maya writing, words typed", WRITE, MAYA),
    steps: [{ type: "a cat riding a skateboard" }],
  },
  {
    ...phonePreview("Phone: Noa describing round 5, words typed", DESCRIBE_FIFTH, NOA),
    steps: [{ type: "a pig on a pool float" }],
  },
  { ...phonePreview("Phone: Sam voting, Leo's drawing picked", VOTE, SAM), steps: PICK_LEO },
  {
    ...phonePreview("Phone (no-TV): Sam voting, Leo's drawing picked", voting(VOTE, [MAYA, DOV, PRIYA]), SAM, true),
    steps: PICK_LEO,
  },
  phonePreview("Phone (no-TV): Priya writing, longest phrase", WRITE_LONGEST, PRIYA, true),
  phonePreview("Phone (no-TV): Maya describing the last link, longest name", DESCRIBE_LONGEST, MAYA, true),
];

function isHostPreview(preview: SketchPhonePreview): preview is SketchHostPreview {
  return preview.surface === "host";
}

function isPlayerPreview(preview: SketchPhonePreview): preview is SketchPlayerPreview {
  return preview.surface === "phone";
}

/** The host previews on their own, typed, for the gallery's TV cases and the tests. */
export const sketchPhoneHostPreviews: SketchHostPreview[] = sketchPhonePreviews.filter(isHostPreview);

/** The phone previews on their own, typed, for the gallery's phone cases and the tests. */
export const sketchPhonePlayerPreviews: SketchPlayerPreview[] =
  sketchPhonePreviews.filter(isPlayerPreview);
