import { describe, expect, it } from "vitest";
import { LEFT_PLAYER_GRACE_MS } from "@opg/sdk";
import type { GameContext, Rng, WordPairContent } from "@opg/sdk";
import type { PlayerId } from "@opg/protocol";
import {
  CLUE_STALL_MS,
  DISCUSS_MS,
  LAST_CHANCE_MS,
  RESULT_CANCELLED_MS,
  RESULT_CAUGHT_MS,
  RESULT_ESCAPED_MS,
  REVEAL_MS,
  TYPING_MIN_INTERVAL_MS,
  VOTE_MS,
  WORD_CHECK_MS,
  resultDurationMs,
  buildClueOrder,
  imposter,
  isOver,
  onAction,
  onDeadline,
  onPlayerRemoved,
  onPlayersChanged,
  imposterActionSchema,
  setup,
  type ImposterAction,
  type ImposterState,
  type ImposterWord,
} from "./index";
import { buildHostView, buildPlayerView } from "./views";
import { POINTS_PER_CORRECT_VOTE } from "./state";

const PAIRS: WordPairContent["items"] = [
  { crew: "apple", decoy: "apricot" },
  { crew: "bridge", decoy: "tunnel" },
  { crew: "coffee", decoy: "cocoa" },
  { crew: "dolphin", decoy: "whale" },
  { crew: "guitar", decoy: "violin" },
  { crew: "mountain", decoy: "hill" },
  { crew: "pizza", decoy: "calzone" },
  { crew: "winter", decoy: "autumn" },
];

const ALL_PAIRS: WordPairContent = { kind: "word-pairs", items: PAIRS };
const ONE_PAIR: WordPairContent = {
  kind: "word-pairs",
  items: [{ crew: "apple", decoy: "apricot" }],
};
const BASE_NOW = 1000;

/** Deterministic LCG so every expectation is reproducible. */
function makeRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  return {
    next,
    int: (maxExclusive) => Math.floor(next() * maxExclusive),
    shuffle: <T>(items: readonly T[]): T[] => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const a = at(copy, i);
        copy[i] = at(copy, j);
        copy[j] = a;
      }
      return copy;
    },
    pick: <T>(items: readonly T[]): T =>
      at(items, Math.floor(next() * items.length)),
  };
}

/** Indexes a fixture, failing loudly instead of silently reading undefined. */
function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`test fixture has no item at index ${index}`);
  }
  return item;
}

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `P${i + 1}`,
    avatar: null,
  }));
}

function makeCtx(opts: {
  n?: number;
  connected?: PlayerId[];
  content?: WordPairContent;
  now?: number;
  seed?: number;
}): GameContext<WordPairContent> {
  const n = opts.n ?? 4;
  const players = makePlayers(n);
  return {
    players,
    connectedIds: opts.connected ?? players.map((p) => p.id),
    rng: makeRng(opts.seed ?? 1),
    now: opts.now ?? BASE_NOW,
    content: opts.content ?? ALL_PAIRS,
  };
}

function withCtx(
  c: GameContext<WordPairContent>,
  patch: Partial<GameContext<WordPairContent>>,
) {
  return { ...c, ...patch };
}

function viewCtx(c: GameContext<WordPairContent>) {
  return { now: c.now };
}

function currentSpeaker(state: ImposterState): PlayerId | null {
  if (state.phase !== "clues") return null;
  return state.clueOrder[state.clueIndex] ?? null;
}

function requiredSpeaker(state: ImposterState): PlayerId {
  const speaker = currentSpeaker(state);
  if (speaker === null) throw new Error("expected the clues phase");
  return speaker;
}

function wordAt(
  state: ImposterState,
  wordIndex = state.wordIndex,
): ImposterWord {
  const word = state.words[wordIndex];
  if (word === undefined) throw new Error(`no word at index ${wordIndex}`);
  return word;
}

function imposterOf(
  state: ImposterState,
  wordIndex = state.wordIndex,
): PlayerId {
  return wordAt(state, wordIndex).imposterId;
}

function otherPlayer(ids: readonly PlayerId[], exclude: PlayerId): PlayerId {
  const found = ids.find((id) => id !== exclude);
  if (found === undefined) throw new Error("expected another player");
  return found;
}

function playerExcept(
  ids: readonly PlayerId[],
  exclude: readonly PlayerId[],
): PlayerId {
  const found = ids.find((id) => !exclude.includes(id));
  if (found === undefined) throw new Error("expected another player");
  return found;
}

function crewIds(ids: readonly PlayerId[], imposterId: PlayerId): PlayerId[] {
  return ids.filter((id) => id !== imposterId);
}

function voteTargetOf(action: ImposterAction | null): PlayerId {
  if (action === null || action.type !== "vote") {
    throw new Error("expected a vote action");
  }
  return action.target;
}

/** Every speaker says "I'm done" in turn, through every lap, until the clues are over. */
function speakAll(state: ImposterState, c: GameContext<WordPairContent>): ImposterState {
  let s = state;
  while (s.phase === "clues") {
    s = onAction(s, requiredSpeaker(s), { type: "done" }, c);
  }
  return s;
}

/** The speakers of every turn from here to the end of the clues, in order. */
function speakersOf(state: ImposterState, c: GameContext<WordPairContent>): PlayerId[] {
  const speakers: PlayerId[] = [];
  let s = state;
  while (s.phase === "clues") {
    const speaker = requiredSpeaker(s);
    speakers.push(speaker);
    s = onAction(s, speaker, { type: "done" }, c);
  }
  return speakers;
}

/** word-check -> clues, then every speaker stands up and the table talks until the vote opens. */
function toVotePhase(
  state: ImposterState,
  c: GameContext<WordPairContent>,
): ImposterState {
  let s = onDeadline(state, c);
  s = speakAll(s, c);
  if (s.phase === "discuss") s = onDeadline(s, c); // -> vote
  return s;
}

/** Plays one complete word and returns the state in `result`. */
function playWord(
  state: ImposterState,
  c: GameContext<WordPairContent>,
  votes: Record<PlayerId, PlayerId>,
  guess: string | null,
): ImposterState {
  let s = onDeadline(state, c); // word-check -> clues
  s = speakAll(s, c);
  if (s.phase === "discuss") s = onDeadline(s, c); // -> vote
  for (const [voter, target] of Object.entries(votes)) {
    if (s.phase !== "vote") break;
    s = onAction(s, voter, { type: "vote", target }, c);
  }
  if (s.phase === "vote") s = onDeadline(s, c); // -> reveal
  if (s.phase === "reveal") s = onDeadline(s, c); // -> last-chance or result
  if (s.phase === "last-chance") {
    s =
      guess === null
        ? onDeadline(s, c)
        : onAction(s, imposterOf(s), { type: "guess", text: guess }, c);
  }
  return s;
}

/** Everyone votes the imposter out; the imposter dumps a vote somewhere safe. */
function votesCaught(state: ImposterState) {
  const imp = imposterOf(state);
  const other = otherPlayer(state.playerIds, imp);
  const votes: Record<PlayerId, PlayerId> = {};
  for (const id of state.playerIds) votes[id] = id === imp ? other : imp;
  return votes;
}

/** The imposter loses: all votes land on one crew member. */
function votesNotCaught(state: ImposterState) {
  const imp = imposterOf(state);
  const target = otherPlayer(state.playerIds, imp);
  const votes: Record<PlayerId, PlayerId> = {};
  for (const id of state.playerIds) votes[id] = id === target ? imp : target;
  return votes;
}

/** Two crew targets tie at the top, so nobody is caught. */
function votesTied(state: ImposterState) {
  const imp = imposterOf(state);
  const crew = crewIds(state.playerIds, imp);
  const c0 = at(crew, 0);
  const c1 = at(crew, 1);
  const c2 = at(crew, 2);
  return { [imp]: c0, [c0]: imp, [c1]: c0, [c2]: imp };
}

/** The same word with another one still to come, so it pays normal points. */
function beforeLast(state: ImposterState): ImposterState {
  return { ...state, words: [...state.words, wordAt(state)] };
}

describe("setup", () => {
  it("picks min(6, items) distinct pairs and seats everyone in the clue order", () => {
    const c = makeCtx({ n: 5, seed: 42 });
    const state = setup(c);

    expect(state.words).toHaveLength(6);
    expect(new Set(state.words.map((w) => w.crew)).size).toBe(6);
    expect(state.playerIds).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    expect(new Set(state.clueOrder)).toEqual(new Set(state.playerIds));
    expect(state.phase).toBe("word-check");
    expect(state.deadline).toBe(BASE_NOW + WORD_CHECK_MS);
    expect(state.scores).toEqual({ p1: 0, p2: 0, p3: 0, p4: 0, p5: 0 });
  });

  it("keeps the same word count when the pack is smaller than six", () => {
    const c = makeCtx({
      n: 4,
      content: { kind: "word-pairs", items: PAIRS.slice(0, 3) },
    });
    expect(setup(c).words).toHaveLength(3);
  });

  it("rotates the clue order per word, whoever the imposter is", () => {
    const c = makeCtx({ n: 4, seed: 7 });
    let state = setup(c);
    const orders: PlayerId[][] = [];
    for (let i = 0; i < state.words.length; i += 1) {
      orders.push([...state.clueOrder]);
      state = onDeadline(playWord(state, c, votesNotCaught(state), null), c);
    }
    expect(isOver(state)).toBe(true);
    expect(orders).toEqual([
      ["p1", "p2", "p3", "p4"],
      ["p2", "p3", "p4", "p1"],
      ["p3", "p4", "p1", "p2"],
      ["p4", "p1", "p2", "p3"],
      ["p1", "p2", "p3", "p4"],
      ["p2", "p3", "p4", "p1"],
    ]);
  });

  it("lets the imposter speak first when the rotation lands on them", () => {
    const openers = Array.from({ length: 40 }, (_, seed) =>
      setup(makeCtx({ n: 4, seed })),
    ).filter((state) => state.clueOrder[0] === imposterOf(state));
    expect(openers.length).toBeGreaterThan(0);

    const c = makeCtx({ n: 4 });
    const clues = onDeadline(at(openers, 0), c);
    expect(requiredSpeaker(clues)).toBe(imposterOf(clues));
  });

  it("never picks the same imposter two words in a row when it can avoid it", () => {
    const c = makeCtx({ n: 4, seed: 9 });
    let state = setup(c);
    const imps: PlayerId[] = [imposterOf(state)];
    for (let i = 1; i < state.words.length; i += 1) {
      state = onDeadline(playWord(state, c, votesNotCaught(state), null), c);
      imps.push(imposterOf(state));
    }
    for (let i = 1; i < imps.length; i += 1) {
      expect(at(imps, i)).not.toBe(at(imps, i - 1));
    }
  });

  it("buildClueOrder starts at wordIndex and wraps", () => {
    expect(buildClueOrder(["a", "b", "c"], 0)).toEqual(["a", "b", "c"]);
    expect(buildClueOrder(["a", "b", "c"], 1)).toEqual(["b", "c", "a"]);
    expect(buildClueOrder(["a", "b", "c"], 5)).toEqual(["c", "a", "b"]);
    expect(buildClueOrder([], 0)).toEqual([]);
  });
});

describe("happy path and scoring", () => {
  it("runs every phase and finishes after the last word", () => {
    const c = makeCtx({ n: 6, seed: 3 });
    let state = setup(c);
    const seen = new Set<string>();
    for (let i = 0; i < state.words.length; i += 1) {
      seen.add(state.phase);
      state = toVotePhase(state, c);
      seen.add("clues");
      expect(state.phase).toBe("vote");
      seen.add(state.phase);
      state = onDeadline(state, c);
      expect(state.phase).toBe("reveal");
      seen.add(state.phase);
      state = onDeadline(state, c);
      seen.add(state.phase);
      if (state.phase === "last-chance") state = onDeadline(state, c);
      expect(state.phase).toBe("result");
      seen.add(state.phase);
      state = onDeadline(state, c);
    }

    expect([...seen]).toEqual(
      expect.arrayContaining([
        "word-check",
        "clues",
        "vote",
        "reveal",
        "result",
      ]),
    );
    expect(isOver(state)).toBe(true);
    expect(state.deadline).toBeNull();
    expect(state.wordIndex).toBe(5);
  });

  it("caught + wrong guess: imposter voters get 500 each", () => {
    const c = makeCtx({ n: 4, seed: 11, content: ONE_PAIR });
    const state = beforeLast(setup(c));
    const imp = imposterOf(state);
    const result = playWord(state, c, votesCaught(state), "definitely wrong");

    expect(result.caught).toBe(true);
    expect(result.guessCorrect).toBe(false);
    for (const id of result.playerIds) {
      expect(result.scores[id]).toBe(id === imp ? 0 : 500);
    }
  });

  it("caught + right guess: imposter gets 500 and voters keep 250 each", () => {
    const c = makeCtx({ n: 4, seed: 12, content: ONE_PAIR });
    const state = beforeLast(setup(c));
    const imp = imposterOf(state);
    const result = playWord(state, c, votesCaught(state), "  The APPLE! ");

    expect(result.caught).toBe(true);
    expect(result.guessCorrect).toBe(true);
    for (const id of result.playerIds) {
      expect(result.scores[id]).toBe(id === imp ? 500 : 250);
    }
  });

  it("caught + a guess one letter off still steals the word", () => {
    const c = makeCtx({ n: 4, seed: 12, content: ONE_PAIR });
    const state = setup(c);
    const crew = wordAt(state).crew;
    const result = playWord(state, c, votesCaught(state), crew.slice(0, -1) + "x");
    expect(result.guessCorrect).toBe(true);
  });

  it("caught + the imposter's own decoy is a miss, even one letter from the crew's word", () => {
    const pairs = [
      { crew: "hotel", decoy: "hostel" },
      { crew: "hostel", decoy: "hotel" },
    ];
    const crewWords = pairs.map((pair) => {
      const c = makeCtx({ n: 4, seed: 12, content: { kind: "word-pairs", items: [pair] } });
      const state = setup(c);
      const { crew, decoy } = wordAt(state);
      expect(playWord(state, c, votesCaught(state), decoy).guessCorrect).toBe(false);
      return crew;
    });
    // The same seed swaps both pairs or neither, so both directions were played.
    expect(new Set(crewWords)).toEqual(new Set(["hotel", "hostel"]));
  });

  it("caught + a Hebrew guess typed with niqqud matches the plain word", () => {
    const pointed: WordPairContent = {
      kind: "word-pairs",
      items: [{ crew: "שלום", decoy: "ברכה" }],
    };
    const c = makeCtx({ n: 4, seed: 12, content: pointed });
    const state = setup(c);
    const result = playWord(state, c, votesCaught(state), "שָׁלוֹם");
    expect(result.guessCorrect).toBe(true);
  });

  it("caught + a Hebrew guess with the article ה matches the bare word", () => {
    const hebrew: WordPairContent = {
      kind: "word-pairs",
      items: [{ crew: "טסט", decoy: "בדיקה" }],
    };
    const c = makeCtx({ n: 4, seed: 12, content: hebrew });
    const state = setup(c);
    const result = playWord(state, c, votesCaught(state), "הטסט");
    expect(result.guessCorrect).toBe(true);
  });

  it("caught + missing guess counts as wrong", () => {
    const c = makeCtx({ n: 4, seed: 13, content: ONE_PAIR });
    const state = setup(c);
    const result = playWord(state, c, votesCaught(state), null);

    expect(result.guessCorrect).toBe(false);
    expect(result.guess).toBeNull();
  });

  it("not caught: imposter gets 1000", () => {
    const c = makeCtx({ n: 4, seed: 14, content: ONE_PAIR });
    const state = beforeLast(setup(c));
    const imp = imposterOf(state);
    const result = playWord(state, c, votesNotCaught(state), null);

    expect(result.caught).toBe(false);
    for (const id of result.playerIds) {
      expect(result.scores[id]).toBe(id === imp ? 1000 : 0);
    }
  });

  it("a tie at the top is not caught", () => {
    const c = makeCtx({ n: 4, seed: 15, content: ONE_PAIR });
    const state = beforeLast(setup(c));
    const imp = imposterOf(state);
    const result = playWord(state, c, votesTied(state), null);

    const tally = result.tally;
    const counts = Object.values(tally).map((v) => v.length);
    expect(Math.max(...counts)).toBe(2);
    expect(counts.filter((n) => n === 2)).toHaveLength(2);
    expect(result.caught).toBe(false);
    expect(result.scores[imp]).toBe(1000);
  });
});

describe("final round", () => {
  const FINAL_AWARDS = [
    { ending: "caught, missed guess", votes: votesCaught, guess: "definitely wrong", forImposter: 0, voters: 1000 },
    { ending: "caught, stolen word", votes: votesCaught, guess: "apple", forImposter: 1000, voters: 500 },
    { ending: "escaped", votes: votesNotCaught, guess: null, forImposter: 2000, voters: 0 },
  ];

  it.each(FINAL_AWARDS)("doubles every award on the last word: $ending", ({ votes, guess, forImposter, voters }) => {
    const c = makeCtx({ n: 4, seed: 12, content: ONE_PAIR });
    const state = setup(c);
    const result = playWord(state, c, votes(state), guess);
    for (const id of result.playerIds) {
      const expected = id === imposterOf(state) ? forImposter : voters;
      expect(result.pointsThisWord[id]).toBe(expected);
      expect(buildPlayerView(result, id).myPoints).toBe(expected);
    }
    expect(buildHostView(result).pointsMultiplier).toBe(2);
  });

  it("tells every view from the word check on, and only on the last word", () => {
    const c = makeCtx({ n: 4, seed: 12 });
    let state = setup(c);
    const byWord: Array<[number | undefined, number | undefined]> = [];
    while (!state.finished) {
      byWord.push([buildHostView(state).pointsMultiplier, buildPlayerView(state, "p1").pointsMultiplier]);
      state = onDeadline(playWord(state, c, votesCaught(state), null), c);
    }
    expect(byWord).toEqual([...Array.from({ length: 5 }, () => [1, 1]), [2, 2]]);
  });

  it("doubles nothing on a last word that is cancelled", () => {
    const c = makeCtx({ n: 4, seed: 12, content: ONE_PAIR });
    const state = setup(c);
    const cancelled = onPlayerRemoved(state, imposterOf(state), c);
    expect(cancelled.phase).toBe("result");
    expect(buildHostView(cancelled).pointsMultiplier).toBe(1);
  });

  it("shows a result saved before final rounds existed at the points it paid", () => {
    const c = makeCtx({ n: 4, seed: 12, content: ONE_PAIR });
    const state = setup(c);
    const { pointsMultiplier: _dropped, ...saved } = playWord(state, c, votesCaught(state), null);
    expect(buildHostView(saved).pointsMultiplier).toBe(1);
    expect(buildPlayerView(saved, "p1").pointsMultiplier).toBe(1);
  });
});

describe("turn order and actions", () => {
  it("only the current speaker can end their turn", () => {
    const c = makeCtx({ n: 4, seed: 21 });
    const state = onDeadline(setup(c), c);
    expect(state.phase).toBe("clues");
    const speaker = requiredSpeaker(state);
    const other = otherPlayer(state.playerIds, speaker);

    expect(onAction(state, other, { type: "done" }, c)).toBe(state);
    const next = onAction(state, speaker, { type: "done" }, c);
    expect(next).not.toBe(state);
    expect(next.doneSpeakerIds).toContain(speaker);
    expect(currentSpeaker(next)).not.toBe(speaker);
  });

  it("rejects done outside the clues phase and finished games", () => {
    const c = makeCtx({ n: 4, seed: 22, content: ONE_PAIR });
    const wordCheck = setup(c);
    expect(onAction(wordCheck, "p1", { type: "done" }, c)).toBe(wordCheck);
    const result = playWord(wordCheck, c, votesNotCaught(wordCheck), null);
    const over = onDeadline(result, c);
    expect(isOver(over)).toBe(true);
    expect(onAction(over, "p1", { type: "done" }, c)).toBe(over);
  });

  it("skips disconnected speakers immediately", () => {
    const c = makeCtx({ n: 4, seed: 23 });
    const base = setup(c);
    const firstSpeaker = at(base.clueOrder, 0);
    const connected = base.playerIds.filter((id) => id !== firstSpeaker);
    const dc = withCtx(c, { connectedIds: connected });

    const clues = onDeadline(base, dc);
    expect(clues.phase).toBe("clues");
    expect(connected).toContain(currentSpeaker(clues));

    // The next speaker also dropped out: the turn skips them.
    const next = at(clues.clueOrder, clues.clueIndex + 1);
    const dc2 = withCtx(c, {
      connectedIds: connected.filter((id) => id !== next),
    });
    const after = onAction(
      clues,
      requiredSpeaker(clues),
      { type: "done" },
      dc2,
    );
    expect(currentSpeaker(after)).not.toBe(next);
  });

  it("goes straight to the vote when nobody is connected", () => {
    const c = makeCtx({ n: 4, seed: 24 });
    const dc = withCtx(c, { connectedIds: [] });
    expect(onDeadline(setup(c), dc).phase).toBe("vote");
  });

  it("gives five or fewer players two laps of clues, and six or more one", () => {
    const turns = [3, 5, 6, 8].map((n) => {
      const c = makeCtx({ n, seed: 24 });
      return speakersOf(onDeadline(setup(c), c), c).length;
    });
    expect(turns).toEqual([6, 10, 6, 8]);
  });

  it("starts lap 2 one seat later, so nobody speaks twice in a row", () => {
    const c = makeCtx({ n: 4, seed: 24 });
    expect(speakersOf(onDeadline(setup(c), c), c)).toEqual([
      "p1", "p2", "p3", "p4",
      "p2", "p3", "p4", "p1",
    ]);
  });

  it("keeps lap 1's order when the players between two turns are away", () => {
    const c = makeCtx({ n: 3, seed: 24, connected: ["p1", "p3"] });
    expect(speakersOf(onDeadline(setup(c), c), c)).toEqual(["p1", "p3", "p1", "p3"]);
  });

  it("starts lap 2 when the last speaker of lap 1 is kicked", () => {
    const c = makeCtx({ n: 4, seed: 24 });
    let state = onDeadline(setup(c), c);
    // Pin the imposter to someone who stays: kicking them would cancel the word.
    state = { ...state, words: state.words.map((word) => ({ ...word, imposterId: "p1" })) };
    for (const speaker of ["p1", "p2", "p3"]) {
      state = onAction(state, speaker, { type: "done" }, c);
    }
    expect(requiredSpeaker(state)).toBe("p4");
    const after = onPlayerRemoved(state, "p4", c);
    expect(after.lap).toBe(2);
    expect(after.deadline).toBe(c.now + CLUE_STALL_MS);
    expect(speakersOf(after, c)).toEqual(["p2", "p3", "p1"]);
  });

  it("does not add a lap when a kick takes a six-player table to five", () => {
    const c = makeCtx({ n: 6, seed: 24 });
    const state = onDeadline(setup(c), c);
    const kicked = playerExcept(state.playerIds, [requiredSpeaker(state), imposterOf(state)]);
    const after = onPlayerRemoved(state, kicked, c);
    expect(buildHostView(after).clueLap).toBeNull();
    expect(speakersOf(after, c)).toHaveLength(5);
  });

  it("tells the last speaker of lap 1 who opens lap 2", () => {
    const c = makeCtx({ n: 3, seed: 24 });
    let state = onDeadline(setup(c), c);
    state = onAction(state, "p1", { type: "done" }, c);
    state = onAction(state, "p2", { type: "done" }, c);
    expect(buildPlayerView(state, "p3").nextSpeakerId).toBe("p2");
    expect(buildHostView(state).clueLap).toEqual({ number: 1, count: 2 });
    state = onAction(state, "p3", { type: "done" }, c);
    expect(requiredSpeaker(state)).toBe("p2");
    expect(buildPlayerView(state, "p2").clueLap).toEqual({ number: 2, count: 2 });
    state = onAction(state, "p2", { type: "done" }, c);
    state = onAction(state, "p3", { type: "done" }, c);
    expect(buildPlayerView(state, "p1").nextSpeakerId).toBeNull();
  });

  it("finishes the one lap a save from before laps was dealt, then plays the new rules", () => {
    const c = makeCtx({ n: 4, seed: 24 });
    const { lap: _lap, lapCount: _lapCount, ...old } = onDeadline(setup(c), c);
    expect(buildHostView(old).clueLap).toBeNull();
    expect(speakersOf(old, c)).toEqual(["p1", "p2", "p3", "p4"]);
    const talk = speakAll(old, c);
    expect(talk.phase).toBe("discuss");
    const next = onDeadline(playWord(old, c, {}, null), c);
    expect(speakersOf(onDeadline(next, c), c)).toHaveLength(8);
  });

  it("closes the vote at once when every player voted", () => {
    const c = makeCtx({ n: 4, seed: 25 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    for (const voter of state.playerIds) {
      expect(state.phase).toBe("vote");
      const target = voter === imp ? otherPlayer(state.playerIds, imp) : imp;
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    expect(state.phase).toBe("reveal");
  });

  it("pulls the vote in to the grace when only disconnected players are missing", () => {
    const c = makeCtx({ n: 4, seed: 25 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const connected = crewIds(state.playerIds, imp);
    const dc = withCtx(c, { connectedIds: connected, now: BASE_NOW + 2000 });

    for (const voter of connected) {
      expect(state.phase).toBe("vote");
      state = onAction(state, voter, { type: "vote", target: imp }, dc);
    }
    // Not closed the instant someone is gone (a locked phone keeps its vote), but pulled in.
    expect(state.phase).toBe("vote");
    expect(state.deadline).toBe(BASE_NOW + 2000 + LEFT_PLAYER_GRACE_MS);
    const due = withCtx(dc, { now: state.deadline ?? 0 });
    expect(onDeadline(state, due).phase).toBe("reveal");
  });

  it("pulls the vote in when the last holdout disconnects after everyone else voted", () => {
    const c = makeCtx({ n: 4, seed: 25 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const crew = crewIds(state.playerIds, imp);
    for (const voter of crew.slice(0, 2)) {
      state = onAction(state, voter, { type: "vote", target: imp }, c);
    }
    const holdouts = state.playerIds.filter((id) => state.votes[id] === undefined);
    expect(holdouts).toHaveLength(2);
    const gone = withCtx(c, {
      now: BASE_NOW + 5000,
      connectedIds: state.playerIds.filter((id) => !holdouts.includes(id)),
    });
    const next = onPlayersChanged(state, gone);
    expect(next.phase).toBe("vote");
    expect(next.deadline).toBe(BASE_NOW + 5000 + LEFT_PLAYER_GRACE_MS);
    // Someone connected still has to vote: nothing happens.
    const oneGone = withCtx(c, {
      connectedIds: state.playerIds.filter((id) => id !== holdouts[0]),
    });
    expect(onPlayersChanged(state, oneGone)).toBe(state);
  });

  it("counts a holdout who reconnects and votes inside the grace", () => {
    const c = makeCtx({ n: 3, seed: 25 });
    let state = toVotePhase(setup(c), c);
    const [first, second, holdout] = state.playerIds;
    if (first === undefined || second === undefined || holdout === undefined)
      throw new Error("expected three players");
    const away = withCtx(c, { connectedIds: [first, second] });
    const originalDeadline = state.deadline;
    state = onAction(state, first, { type: "vote", target: second }, away);
    state = onAction(state, second, { type: "vote", target: first }, away);
    expect(state.phase).toBe("vote");
    const back = withCtx(c, { now: BASE_NOW + 3000 });
    const restored = onPlayersChanged(state, back);
    expect(restored.deadline).toBe(originalDeadline);
    expect(onPlayersChanged(restored, back)).toBe(restored);
    state = onAction(restored, holdout, { type: "vote", target: first }, back);
    expect(state.phase).toBe("reveal");
    expect(state.votes[holdout]).toBe(first);
  });

  it("ignores self votes, unknown targets, second votes and wrong-phase votes", () => {
    const c = makeCtx({ n: 4, seed: 26 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const voter = otherPlayer(state.playerIds, imp);

    expect(onAction(state, voter, { type: "vote", target: voter }, c)).toBe(
      state,
    );
    expect(onAction(state, voter, { type: "vote", target: "nobody" }, c)).toBe(
      state,
    );

    state = onAction(state, voter, { type: "vote", target: imp }, c);
    expect(state.votes[voter]).toBe(imp);
    expect(onAction(state, voter, { type: "vote", target: imp }, c)).toBe(
      state,
    );

    const wordCheck = setup(c);
    expect(onAction(wordCheck, "p1", { type: "vote", target: "p2" }, c)).toBe(
      wordCheck,
    );
  });

  it("advances exactly one phase per deadline and sets the next deadline", () => {
    const c = makeCtx({ n: 4, seed: 27 });
    let state = setup(c);
    expect(state.deadline).toBe(c.now + WORD_CHECK_MS);

    const t1 = withCtx(c, { now: c.now + WORD_CHECK_MS });
    state = onDeadline(state, t1);
    expect(state.phase).toBe("clues");
    // Not a clue timer — no countdown is shown. It is the backstop for a turn whose
    // "I'm done" never lands, and it re-arms on every turn.
    expect(state.deadline).toBe(t1.now + CLUE_STALL_MS);

    const t2 = withCtx(c, { now: t1.now + 1 });
    const firstSpeaker = state.clueIndex;
    state = onDeadline(state, t2);
    expect(state.phase).toBe("clues");
    expect(state.clueIndex).not.toBe(firstSpeaker);
    expect(state.deadline).toBe(t2.now + CLUE_STALL_MS);
  });

  it("a stalled clue turn recovers on its own instead of waiting for the VIP", () => {
    const c = makeCtx({ n: 4, seed: 27 });
    let state = onDeadline(setup(c), withCtx(c, { now: c.now + WORD_CHECK_MS }));
    expect(state.phase).toBe("clues");
    const stuckOn = state.clueIndex;

    // Nobody taps "I'm done" — the tap was dropped, or the phone slept.
    const later = withCtx(c, { now: state.deadline ?? 0 });
    state = onDeadline(state, later);

    expect(state.phase).toBe("clues");
    expect(state.clueIndex).not.toBe(stuckOn);
  });

  it("uses the phase deadlines for vote, reveal, last chance and result", () => {
    const c = makeCtx({ n: 4, seed: 28, content: ONE_PAIR });
    let state = setup(c);
    state = toVotePhase(state, c);
    expect(state.deadline).toBe(c.now + VOTE_MS);

    state = onDeadline(state, c);
    expect(state.phase).toBe("reveal");
    expect(state.deadline).toBe(c.now + REVEAL_MS);

    // Force a caught reveal so the last-chance phase appears.
    state = toVotePhase(
      setup(makeCtx({ n: 4, seed: 28, content: ONE_PAIR })),
      c,
    );
    for (const [voter, target] of Object.entries(votesCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    expect(state.phase).toBe("reveal");
    state = onDeadline(state, c);
    expect(state.phase).toBe("last-chance");
    expect(state.deadline).toBe(c.now + LAST_CHANCE_MS);

    state = onDeadline(state, c);
    expect(state.phase).toBe("result");
    expect(state.caught).toBe(true);
    expect(state.deadline).toBe(c.now + RESULT_CAUGHT_MS);
    expect(state.deadline).toBe(c.now + resultDurationMs(true));
  });

  it("uses the escaped result duration when the imposter got away", () => {
    const c = makeCtx({ n: 4, seed: 61, content: ONE_PAIR });
    let state = toVotePhase(setup(c), c);
    for (const [voter, target] of Object.entries(votesNotCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "vote") state = onDeadline(state, c); // -> reveal
    expect(state.phase).toBe("reveal");
    state = onDeadline(state, c); // reveal -> result (not caught skips last-chance)
    expect(state.phase).toBe("result");
    expect(state.caught).toBe(false);
    expect(state.deadline).toBe(c.now + RESULT_ESCAPED_MS);
    expect(state.deadline).toBe(c.now + resultDurationMs(false));
  });

  it("only the imposter can guess, and only once", () => {
    const c = makeCtx({ n: 4, seed: 29, content: ONE_PAIR });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    for (const [voter, target] of Object.entries(votesCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "reveal") state = onDeadline(state, c);
    expect(state.phase).toBe("last-chance");
    const crew = otherPlayer(state.playerIds, imp);

    expect(onAction(state, crew, { type: "guess", text: "apple" }, c)).toBe(
      state,
    );
    const guessed = onAction(state, imp, { type: "guess", text: "apple" }, c);
    expect(guessed.phase).toBe("result");
    expect(guessed.guessCorrect).toBe(true);
  });
});

describe("table talk", () => {
  function toDiscuss(c: GameContext<WordPairContent>): ImposterState {
    const state = speakAll(onDeadline(setup(c), c), c);
    expect(state.phase).toBe("discuss");
    return state;
  }

  it("opens the vote when the VIP says so, and for nobody else", () => {
    const c = withCtx(makeCtx({ n: 4, seed: 30 }), { vipId: "p2" });
    const talk = toDiscuss(c);
    expect(onAction(talk, "p1", { type: "open-vote" }, c)).toBe(talk);
    const later = withCtx(c, { now: BASE_NOW + 20_000 });
    const vote = onAction(talk, "p2", { type: "open-vote" }, later);
    expect(vote.phase).toBe("vote");
    expect(vote.deadline).toBe(BASE_NOW + 20_000 + VOTE_MS);
    // A second tap from a slow phone must not skip the ballot too.
    expect(onAction(vote, "p2", { type: "open-vote" }, later)).toBe(vote);
  });

  it("ignores the VIP's tap while clues are still going", () => {
    const c = withCtx(makeCtx({ n: 4, seed: 30 }), { vipId: "p1" });
    const clues = onDeadline(setup(c), c);
    expect(onAction(clues, "p1", { type: "open-vote" }, c)).toBe(clues);
  });

  it("opens the vote by itself at the backstop when the VIP is gone", () => {
    const c = withCtx(makeCtx({ n: 4, seed: 30 }), { vipId: "p1" });
    const talk = toDiscuss(c);
    const away = withCtx(c, { connectedIds: ["p2", "p3", "p4"] });
    expect(onPlayersChanged(talk, away)).toBe(talk);
    expect(talk.deadline).toBe(BASE_NOW + DISCUSS_MS);
    expect(onDeadline(talk, withCtx(away, { now: BASE_NOW + DISCUSS_MS })).phase).toBe("vote");
  });

  it("keeps everyone's own word on their phone, and nobody else's secrets", () => {
    const c = makeCtx({ n: 4, seed: 30 });
    const talk = toDiscuss(c);
    const { crew, decoy, imposterId } = wordAt(talk);
    for (const id of talk.playerIds) {
      const view = buildPlayerView(talk, id);
      const [own, other] = id === imposterId ? [decoy, crew] : [crew, decoy];
      expect(view.word).toBe(own);
      expect(view.imposterId).toBeNull();
      expect(JSON.stringify(view)).not.toContain(other);
    }
    const host = JSON.stringify(buildHostView(talk));
    expect(host).not.toContain(crew);
    expect(host).not.toContain(decoy);
  });

  it("keeps talking when a crew member is kicked, and cancels the word when the imposter is", () => {
    const c = makeCtx({ n: 4, seed: 30 });
    const talk = toDiscuss(c);
    const crew = otherPlayer(talk.playerIds, imposterOf(talk));
    const after = onPlayerRemoved(talk, crew, c);
    expect(after.phase).toBe("discuss");
    expect(after.deadline).toBe(talk.deadline);
    expect(onPlayerRemoved(talk, imposterOf(talk), c).phase).toBe("result");
  });
});

describe("onPlayersChanged", () => {
  it("gives a speaker who disconnects a short grace, then passes the turn", () => {
    const c = makeCtx({ n: 4, seed: 40 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const stillConnected = clues.playerIds.filter((id) => id !== speaker);
    const dc = withCtx(c, { now: BASE_NOW + 5000, connectedIds: stillConnected });

    const held = onPlayersChanged(clues, dc);
    expect(held.phase).toBe("clues");
    expect(currentSpeaker(held)).toBe(speaker);
    expect(held.doneSpeakerIds).not.toContain(speaker);
    expect(held.deadline).toBe(BASE_NOW + 5000 + LEFT_PLAYER_GRACE_MS);
    expect(onPlayersChanged(held, withCtx(dc, { now: BASE_NOW + 6000 }))).toBe(held);

    const after = onDeadline(held, withCtx(dc, { now: held.deadline ?? 0 }));
    expect(after.phase).toBe("clues");
    expect(after.doneSpeakerIds).not.toContain(speaker);
    expect(after.skippedSpeakerIds).toContain(speaker);
    expect(currentSpeaker(after)).not.toBe(speaker);
    expect(stillConnected).toContain(currentSpeaker(after));
  });

  it("ends the clue phase when the last connected speaker's grace runs out", () => {
    const c = makeCtx({ n: 4, seed: 41 });
    const base = setup(c);
    // Only two of the four players are connected, so clues visits just them.
    const connectedTwo = base.playerIds.slice(0, 2);
    const dc = withCtx(c, { connectedIds: connectedTwo });
    let clues = onDeadline(base, dc);
    expect(clues.phase).toBe("clues");

    const first = requiredSpeaker(clues);
    clues = onAction(clues, first, { type: "done" }, dc);
    expect(clues.phase).toBe("clues");
    const last = requiredSpeaker(clues);
    expect(connectedTwo).toContain(last);

    const gone = withCtx(c, { connectedIds: connectedTwo.filter((id) => id !== last) });
    const held = onPlayersChanged(clues, gone);
    expect(held.phase).toBe("clues");
    // Lap 2 has only the first speaker left; once they are done there is nobody to wait for.
    const lapTwo = onDeadline(held, withCtx(gone, { now: held.deadline ?? 0 }));
    expect(requiredSpeaker(lapTwo)).toBe(first);
    expect(onAction(lapTwo, first, { type: "done" }, gone).phase).toBe("discuss");
  });

  it("does nothing when someone other than the current speaker disconnects or reconnects", () => {
    const c = makeCtx({ n: 4, seed: 42 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const bystander = otherPlayer(clues.playerIds, speaker);
    const dc = withCtx(c, {
      connectedIds: clues.playerIds.filter((id) => id !== bystander),
    });
    expect(onPlayersChanged(clues, dc)).toBe(clues);
    expect(onPlayersChanged(clues, c)).toBe(clues);
  });

  it("gives the turn back, with its own backstop, to a speaker who returns inside the grace", () => {
    const c = makeCtx({ n: 4, seed: 43 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const withoutSpeaker = clues.playerIds.filter((id) => id !== speaker);
    const held = onPlayersChanged(
      clues,
      withCtx(c, { now: BASE_NOW + 1000, connectedIds: withoutSpeaker }),
    );
    expect(held.deadline).toBe(BASE_NOW + 1000 + LEFT_PLAYER_GRACE_MS);

    const back = withCtx(c, { now: BASE_NOW + 4000 });
    const returned = onPlayersChanged(held, back);
    expect(currentSpeaker(returned)).toBe(speaker);
    expect(returned.deadline).toBe(clues.deadline);
    expect(onPlayersChanged(returned, back)).toBe(returned);

    const done = onAction(returned, speaker, { type: "done" }, back);
    expect(done.doneSpeakerIds).toContain(speaker);
    expect(currentSpeaker(done)).not.toBe(speaker);
  });

  it("does not rewind or double-advance when a speaker returns after the grace passed the turn", () => {
    const c = makeCtx({ n: 4, seed: 43 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const gone = withCtx(c, {
      connectedIds: clues.playerIds.filter((id) => id !== speaker),
    });
    const held = onPlayersChanged(clues, gone);
    const advanced = onDeadline(held, withCtx(gone, { now: held.deadline ?? 0 }));
    expect(currentSpeaker(advanced)).not.toBe(speaker);

    const reconnected = onPlayersChanged(
      advanced,
      withCtx(c, { now: (held.deadline ?? 0) + 1000 }),
    );
    expect(reconnected).toBe(advanced);
  });

  it("is a no-op outside the clues phase", () => {
    const c = makeCtx({ n: 4, seed: 44 });
    const wordCheck = setup(c);
    const dc = withCtx(c, { connectedIds: [] });
    expect(onPlayersChanged(wordCheck, dc)).toBe(wordCheck);
  });
});

describe("word history for awards", () => {
  it("records one entry per scored word and skips a cancelled word", () => {
    const c = makeCtx({ n: 4, seed: 71, content: ONE_PAIR });
    const state = setup(c);
    const imp = imposterOf(state);
    const result = playWord(state, c, votesCaught(state), "apple");

    expect(result.history).toHaveLength(1);
    const [entry] = result.history ?? [];
    expect(entry?.imposterId).toBe(imp);
    expect(entry?.caught).toBe(true);
    expect(entry?.guessCorrect).toBe(true);
    expect(entry?.playerIds).toEqual(result.playerIds);
    expect(entry?.votes).toEqual(votesCaught(state));
  });

  it("does not record history when the imposter is kicked mid-word", () => {
    const c = makeCtx({ n: 4, seed: 72, content: ONE_PAIR });
    const state = onDeadline(setup(c), c); // clues
    const imp = imposterOf(state);
    const after = onPlayerRemoved(state, imp, c);
    expect(after.phase).toBe("result");
    expect(after.history ?? []).toEqual([]);
  });

  it("accumulates history across every word, including the last", () => {
    const c = makeCtx({
      n: 4,
      seed: 73,
      content: { kind: "word-pairs", items: PAIRS.slice(0, 2) },
    });
    let state = setup(c);
    state = playWord(state, c, votesNotCaught(state), null);
    state = onDeadline(state, c); // -> next word-check
    expect(state.history).toHaveLength(1);
    state = playWord(state, c, votesNotCaught(state), null);
    expect(state.history).toHaveLength(2);
    expect(isOver(onDeadline(state, c))).toBe(true);
  });
});

describe("resultDurationMs", () => {
  it("maps caught, escaped and cancelled to their durations", () => {
    expect(resultDurationMs(true)).toBe(RESULT_CAUGHT_MS);
    expect(resultDurationMs(false)).toBe(RESULT_ESCAPED_MS);
    expect(resultDurationMs(null)).toBe(RESULT_CANCELLED_MS);
  });
});

/** Drives a fresh caught last-chance phase for the given ctx. */
function toLastChance(c: GameContext<WordPairContent>): ImposterState {
  let state = toVotePhase(setup(c), c);
  for (const [voter, target] of Object.entries(votesCaught(state))) {
    state = onAction(state, voter, { type: "vote", target }, c);
  }
  if (state.phase === "vote") state = onDeadline(state, c);
  if (state.phase === "reveal") state = onDeadline(state, c);
  return state;
}

describe("typing action", () => {
  it("accepts a length change and records the length and timestamp", () => {
    const c = makeCtx({ n: 4, seed: 61, content: ONE_PAIR });
    const state = toLastChance(c);
    expect(state.phase).toBe("last-chance");
    const imp = imposterOf(state);

    const next = onAction(state, imp, { type: "typing", length: 3 }, c);
    expect(next).not.toBe(state);
    expect(next.guessLength).toBe(3);
    expect(next.guessLengthAt).toBe(c.now);
  });

  it("rejects typing outside the last-chance phase", () => {
    const c = makeCtx({ n: 4, seed: 62, content: ONE_PAIR });
    const state = toVotePhase(setup(c), c);
    expect(state.phase).not.toBe("last-chance");
    expect(onAction(state, "p1", { type: "typing", length: 2 }, c)).toBe(state);
  });

  it("rejects typing from anyone but the imposter", () => {
    const c = makeCtx({ n: 4, seed: 63, content: ONE_PAIR });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    const crew = otherPlayer(state.playerIds, imp);
    expect(onAction(state, crew, { type: "typing", length: 2 }, c)).toBe(state);
  });

  it("rejects typing once a guess is already in", () => {
    const c = makeCtx({ n: 4, seed: 64, content: ONE_PAIR });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    const guessed = onAction(state, imp, { type: "guess", text: "apple" }, c);
    expect(guessed.phase).toBe("result");
    expect(onAction(guessed, imp, { type: "typing", length: 2 }, c)).toBe(
      guessed,
    );

    // A guess submitted mid-phase (defensive: normal play always leaves
    // last-chance the moment a guess lands) still blocks further typing.
    const stillLastChance = { ...state, guess: "apple" };
    expect(
      onAction(stillLastChance, imp, { type: "typing", length: 2 }, c),
    ).toBe(stillLastChance);
  });

  it("rejects a length unchanged from the current one", () => {
    const c = makeCtx({ n: 4, seed: 65, content: ONE_PAIR });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    expect(state.guessLength ?? 0).toBe(0);
    expect(onAction(state, imp, { type: "typing", length: 0 }, c)).toBe(state);
  });

  it("treats a missing guessLength (an old snapshot) as zero", () => {
    const c = makeCtx({ n: 4, seed: 68, content: ONE_PAIR });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    const legacy: ImposterState = { ...state };
    delete legacy.guessLength;
    delete legacy.guessLengthAt;

    expect(onAction(legacy, imp, { type: "typing", length: 0 }, c)).toBe(
      legacy,
    );
    const typed = onAction(legacy, imp, { type: "typing", length: 3 }, c);
    expect(typed.guessLength).toBe(3);
  });

  it("rejects an update sent before the throttle interval elapses", () => {
    const c = makeCtx({ n: 4, seed: 66, content: ONE_PAIR });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    const first = onAction(state, imp, { type: "typing", length: 3 }, c);
    expect(first.guessLength).toBe(3);

    const soon = withCtx(c, {
      now: c.now + TYPING_MIN_INTERVAL_MS - 1,
    });
    expect(onAction(first, imp, { type: "typing", length: 5 }, soon)).toBe(
      first,
    );

    const later = withCtx(c, { now: c.now + TYPING_MIN_INTERVAL_MS });
    const second = onAction(first, imp, { type: "typing", length: 5 }, later);
    expect(second).not.toBe(first);
    expect(second.guessLength).toBe(5);
    expect(second.guessLengthAt).toBe(later.now);
  });

  it("rejects a length above the schema max", () => {
    expect(
      imposterActionSchema.safeParse({ type: "typing", length: 41 }).success,
    ).toBe(false);
    expect(
      imposterActionSchema.safeParse({ type: "typing", length: -1 }).success,
    ).toBe(false);
    expect(
      imposterActionSchema.safeParse({ type: "typing", length: 40 }).success,
    ).toBe(true);
    expect(
      imposterActionSchema.safeParse({ type: "typing", length: 0 }).success,
    ).toBe(true);
  });

  it("resets the guess length when the next word's last-chance starts", () => {
    const c = makeCtx({
      n: 4,
      seed: 67,
      content: { kind: "word-pairs", items: PAIRS.slice(0, 2) },
    });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    const typed = onAction(state, imp, { type: "typing", length: 4 }, c);
    expect(typed.guessLength).toBe(4);

    const result = onDeadline(typed, c); // last-chance timeout -> result
    expect(result.phase).toBe("result");
    const nextWord = onDeadline(result, c); // result -> next word-check
    expect(nextWord.phase).toBe("word-check");
    expect(nextWord.guessLength).toBe(0);
    expect(nextWord.guessLengthAt).toBeNull();
  });
});

describe("view secrecy", () => {
  const c = makeCtx({ n: 4, seed: 31 });
  const state = setup(c);
  const imp = imposterOf(state);
  const { crew: crewWord, decoy } = wordAt(state, 0);

  function crewJsons(s: ImposterState): string[] {
    return crewIds(s.playerIds, imp).map((id) =>
      JSON.stringify(imposter.playerView(s, id, viewCtx(c))),
    );
  }

  it("hides the decoy word and the imposter identity during word-check", () => {
    for (const json of crewJsons(state)) {
      expect(json).not.toContain(decoy);
      expect(json).not.toContain(`"imposterId":"${imp}"`);
      expect(json).toContain(crewWord);
    }
    const impView = imposter.playerView(state, imp, viewCtx(c));
    expect(impView.role).toBe("imposter");
    expect(impView.word).toBe(decoy);
    expect(JSON.stringify(impView)).not.toContain(crewWord);
  });

  it("hides the decoy word and the imposter identity during clues", () => {
    const clues = onDeadline(state, c);
    for (const json of crewJsons(clues)) {
      expect(json).not.toContain(decoy);
      expect(json).not.toContain(`"imposterId":"${imp}"`);
    }
    for (const id of clues.playerIds) {
      expect(imposter.playerView(clues, id, viewCtx(c)).imposterId).toBeNull();
    }
    for (const id of crewIds(clues.playerIds, imp)) {
      expect(imposter.playerView(clues, id, viewCtx(c)).role).toBe("crew");
    }
  });

  it("hides the decoy word and the imposter identity during the vote", () => {
    const vote = toVotePhase(state, c);
    expect(vote.phase).toBe("vote");
    for (const json of crewJsons(vote)) {
      expect(json).not.toContain(decoy);
      expect(json).not.toContain(`"imposterId":"${imp}"`);
    }
  });

  it("keeps the host view free of secrets before the reveal", () => {
    const wordCheck = imposter.hostView(state, viewCtx(c));
    expect(wordCheck.imposterId).toBeNull();
    expect(wordCheck.decoyWord).toBeNull();
    expect(wordCheck.tally).toBeNull();
    expect(wordCheck.crewWord).toBeNull();

    const vote = toVotePhase(state, c);
    const hostVote = imposter.hostView(vote, viewCtx(c));
    expect(hostVote.imposterId).toBeNull();
    expect(hostVote.decoyWord).toBeNull();
    expect(hostVote.caught).toBeNull();
  });

  it("reveals the imposter only from the reveal on, and the crew word only in the result", () => {
    const oneCtx = makeCtx({ n: 4, seed: 31, content: ONE_PAIR });
    const start = setup(oneCtx);
    const oneImp = imposterOf(start);
    const revealed = onDeadline(toVotePhase(start, oneCtx), oneCtx);
    expect(revealed.phase).toBe("reveal");

    const hostReveal = imposter.hostView(revealed, viewCtx(oneCtx));
    expect(hostReveal.imposterId).toBe(oneImp);
    expect(hostReveal.decoyWord).toBe("apricot");
    expect(hostReveal.caught).toBe(false);
    expect(hostReveal.tally).not.toBeNull();
    expect(hostReveal.crewWord).toBeNull();

    const playerReveal = imposter.playerView(revealed, oneImp, viewCtx(oneCtx));
    expect(playerReveal.imposterId).toBe(oneImp);
    expect(playerReveal.crewWord).toBeNull();

    const result = onDeadline(revealed, oneCtx);
    expect(result.phase).toBe("result");
    const hostResult = imposter.hostView(result, viewCtx(oneCtx));
    expect(hostResult.crewWord).toBe("apple");
    expect(hostResult.pointsThisWord).not.toBeNull();
  });

  it("gives the imposter their decoy word back only during last chance", () => {
    const oneCtx = makeCtx({ n: 4, seed: 32, content: ONE_PAIR });
    let s = setup(oneCtx);
    s = toVotePhase(s, oneCtx);
    const lastChanceImposter = imposterOf(s);
    for (const [voter, target] of Object.entries(votesCaught(s))) {
      s = onAction(s, voter, { type: "vote", target }, oneCtx);
    }
    if (s.phase === "vote") s = onDeadline(s, oneCtx);
    if (s.phase === "reveal") s = onDeadline(s, oneCtx);
    expect(s.phase).toBe("last-chance");
    expect(
      imposter.playerView(s, lastChanceImposter, viewCtx(oneCtx)).decoyWord,
    ).toBe("apricot");
    expect(
      imposter.playerView(s, lastChanceImposter, viewCtx(oneCtx))
        .isMyLastChance,
    ).toBe(true);

    s = onDeadline(s, oneCtx);
    expect(s.phase).toBe("result");
    expect(
      imposter.playerView(s, lastChanceImposter, viewCtx(oneCtx)).decoyWord,
    ).toBeNull();
  });

  it("gives the host the guess LENGTH only during last chance, and never the letters", () => {
    const lcCtx = makeCtx({ n: 4, seed: 33, content: ONE_PAIR });
    const lcState = toLastChance(lcCtx);
    expect(lcState.phase).toBe("last-chance");
    const lcImp = imposterOf(lcState);
    const typed = onAction(
      lcState,
      lcImp,
      { type: "typing", length: 5 },
      lcCtx,
    );

    const hostDuring = imposter.hostView(typed, viewCtx(lcCtx));
    expect(hostDuring.guessLength).toBe(5);
    expect(hostDuring.guess).toBeNull();
    const { crew } = wordAt(typed);
    expect(JSON.stringify(hostDuring)).not.toContain(crew);

    const hostWordCheck = imposter.hostView(setup(lcCtx), viewCtx(lcCtx));
    expect(hostWordCheck.guessLength).toBeNull();

    const guessed = onAction(
      typed,
      lcImp,
      { type: "guess", text: "apple" },
      lcCtx,
    );
    expect(guessed.phase).toBe("result");
    expect(imposter.hostView(guessed, viewCtx(lcCtx)).guessLength).toBeNull();
  });
});

describe("awards wiring", () => {
  it("exposes imposterAwards as the game's awards hook", () => {
    const c = makeCtx({ n: 4, seed: 74, content: ONE_PAIR });
    const state = setup(c);
    const result = playWord(state, c, votesCaught(state), "apple");
    expect(imposter.awards?.(result)).toEqual([
      { id: "word-thief", playerIds: [imposterOf(state)], value: 1 },
    ]);
  });
});

describe("parseAction", () => {
  it("accepts the valid shapes", () => {
    expect(imposterActionSchema.parse({ type: "open-vote" })).toEqual({ type: "open-vote" });
    expect(
      imposterActionSchema.safeParse({ type: "done" }).data ?? null,
    ).toEqual({ type: "done" });
    expect(
      imposterActionSchema.safeParse({ type: "vote", target: "p1" }).data ??
        null,
    ).toEqual({
      type: "vote",
      target: "p1",
    });
    expect(
      imposterActionSchema.safeParse({ type: "guess", text: "  apple  " })
        .data ?? null,
    ).toEqual({
      type: "guess",
      text: "apple",
    });
  });

  it("rejects malformed payloads", () => {
    const bad: unknown[] = [
      null,
      undefined,
      42,
      "vote",
      [],
      {},
      { type: "nope" },
      { type: "vote" },
      { type: "vote", target: 5 },
      { type: "vote", target: "" },
      { type: "guess" },
      { type: "guess", text: 7 },
      { type: "guess", text: "   " },
      { type: "guess", text: "x".repeat(41) },
    ];
    for (const raw of bad)
      expect(imposterActionSchema.safeParse(raw).data ?? null).toBeNull();
    expect(
      imposterActionSchema.safeParse({ type: "guess", text: "x".repeat(40) })
        .data ?? null,
    ).not.toBeNull();
  });
});

describe("onPlayerRemoved", () => {
  it("drops a kicked crew member from the roster and the speaking order", () => {
    const c = makeCtx({ n: 4, seed: 41 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const kicked = playerExcept(clues.playerIds, [speaker, imposterOf(clues)]);

    const after = onPlayerRemoved(clues, kicked, c);
    expect(after.playerIds).not.toContain(kicked);
    expect(after.clueOrder).not.toContain(kicked);
    expect(after.scores[kicked]).toBeUndefined();
    expect(currentSpeaker(after)).toBe(speaker);
  });

  it("resumes from the next speaker when the speaker is kicked", () => {
    const c = makeCtx({ n: 4, seed: 42 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const expectedNext = at(clues.clueOrder, clues.clueIndex + 1);

    const after = onPlayerRemoved(clues, speaker, c);
    expect(after.phase).toBe("clues");
    expect(currentSpeaker(after)).toBe(expectedNext);
  });

  it("jumps to the result with no points when the imposter is kicked mid-word", () => {
    const c = makeCtx({ n: 4, seed: 43, content: ONE_PAIR });
    const state = onDeadline(setup(c), c); // clues
    const imp = imposterOf(state);
    const after = onPlayerRemoved(state, imp, c);

    expect(after.phase).toBe("result");
    expect(after.caught).toBeNull();
    expect(after.guess).toBeNull();
    expect(after.deadline).toBe(c.now + RESULT_CANCELLED_MS);
    expect(after.deadline).toBe(c.now + resultDurationMs(null));
    expect(after.playerIds).not.toContain(imp);
    for (const id of after.playerIds) expect(after.pointsThisWord[id]).toBe(0);
    expect(isOver(after)).toBe(false);
  });

  it("ends the game on the next deadline after the imposter is kicked on the last word", () => {
    const c = makeCtx({ n: 4, seed: 44, content: ONE_PAIR });
    const state = setup(c);
    const after = onPlayerRemoved(state, imposterOf(state), c);
    expect(onDeadline(after, c).finished).toBe(true);
  });

  it("removes a voted player's vote and any votes cast for them", () => {
    const c = makeCtx({ n: 4, seed: 45 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const crew = crewIds(state.playerIds, imp);
    const a = at(crew, 0);
    const b = at(crew, 1);
    state = onAction(state, imp, { type: "vote", target: a }, c);
    state = onAction(state, a, { type: "vote", target: imp }, c);
    state = onAction(state, b, { type: "vote", target: imp }, c);

    const after = onPlayerRemoved(state, imp, c);
    expect(after.votes[imp]).toBeUndefined();
    for (const target of Object.values(after.votes))
      expect(target).not.toBe(imp);
    expect(after.phase).toBe("result"); // the imposter was kicked mid-word
  });

  it("ignores a removal for someone not in the game", () => {
    const c = makeCtx({ n: 4, seed: 46 });
    const state = setup(c);
    expect(onPlayerRemoved(state, "ghost", c)).toBe(state);
  });

  it("recounts the vote after a crew member is kicked", () => {
    const c = makeCtx({ n: 4, seed: 47 });
    const state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const crew = crewIds(state.playerIds, imp);
    const a = at(crew, 0);
    const b = at(crew, 1);
    const c3 = at(crew, 2);
    const onlyAAndC3 = withCtx(c, { connectedIds: [a, c3] });
    const voted = onAction(state, a, { type: "vote", target: imp }, onlyAAndC3);
    expect(voted.phase).toBe("vote");

    // c3 is kicked before voting; a is the only remaining connected voter, so the vote
    // is pulled in to the grace rather than closed (b and the imposter may come back).
    const closed = onPlayerRemoved(voted, c3, onlyAAndC3);
    expect(closed.phase).toBe("vote");
    expect(closed.deadline).toBe(BASE_NOW + LEFT_PLAYER_GRACE_MS);
    expect(closed.votes[c3]).toBeUndefined();

    // With an outstanding connected voter the vote stays open.
    const stillOpen = onPlayerRemoved(
      voted,
      c3,
      withCtx(c, { connectedIds: [b] }),
    );
    expect(stillOpen.phase).toBe("vote");
  });
});

describe("ceremony freeze", () => {
  it("keeps the tally, roster and verdict when a voter is kicked mid-reveal", () => {
    const c = makeCtx({ n: 4, seed: 51 });
    let state = toVotePhase(setup(c), c);
    for (const [voter, target] of Object.entries(votesTied(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "vote") state = onDeadline(state, c);
    expect(state.phase).toBe("reveal");
    const before = buildHostView(state);
    expect(before.tally).not.toBeNull();

    const after = onPlayerRemoved(state, at(state.playerIds, 0), c);
    const frozen = buildHostView(after);
    expect(after.phase).toBe("reveal");
    expect(frozen.tally).toEqual(before.tally);
    expect(frozen.revealPlayerIds).toEqual(before.revealPlayerIds);
    expect(after.caught).toBe(state.caught);
  });

  it("keeps the caught verdict and the crew's points when the imposter is kicked mid-reveal", () => {
    const c = makeCtx({ n: 4, seed: 71 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const crew = crewIds(state.playerIds, imp);
    for (const [voter, target] of Object.entries(votesCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "vote") state = onDeadline(state, c);
    expect(state.phase).toBe("reveal");
    expect(state.caught).toBe(true);

    // The room has already been shown "caught". Kicking the imposter now used to cancel the
    // word outright, taking back the 500 each the crew had just earned for voting correctly.
    const after = onPlayerRemoved(state, imp, c);

    expect(after.phase).toBe("result");
    expect(after.caught).toBe(true);
    for (const id of crew) {
      expect(after.scores[id]).toBe(POINTS_PER_CORRECT_VOTE);
    }
    expect(after.scores[imp]).toBeUndefined();
  });

  it("resolves the word when the imposter is kicked during their last chance", () => {
    const c = makeCtx({ n: 4, seed: 72 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    const crew = crewIds(state.playerIds, imp);
    for (const [voter, target] of Object.entries(votesCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "vote") state = onDeadline(state, c);
    state = onDeadline(state, c);
    expect(state.phase).toBe("last-chance");

    // There is nobody left to make the guess, and a guess that never arrives is a wrong one.
    const after = onPlayerRemoved(state, imp, c);

    expect(after.phase).toBe("result");
    expect(after.caught).toBe(true);
    for (const id of crew) {
      expect(after.scores[id]).toBe(POINTS_PER_CORRECT_VOTE);
    }
  });

  it("does not award a kicked imposter the word they were about to win", () => {
    const c = makeCtx({ n: 4, seed: 73 });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    for (const [voter, target] of Object.entries(votesNotCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "vote") state = onDeadline(state, c);
    expect(state.caught).toBe(false);

    const after = onPlayerRemoved(state, imp, c);

    // Resolving the word must not put a removed player back into the scoreboard.
    expect(after.phase).toBe("result");
    expect(after.scores[imp]).toBeUndefined();
    expect(after.playerIds).not.toContain(imp);
  });

  it("re-picks the imposter of a later word when they are kicked before it starts", () => {
    const c = makeCtx({ n: 4, seed: 52 });
    const start = setup(c);
    expect(start.words.length).toBeGreaterThan(1);
    const ghost = start.words[1]?.imposterId ?? "";
    expect(ghost).not.toBe("");

    let state = playWord(start, c, votesCaught(start), null);
    state = onPlayerRemoved(state, ghost, c);
    state = onDeadline(state, c);

    expect(state.phase).toBe("word-check");
    expect(state.wordIndex).toBe(1);
    expect(state.playerIds).not.toContain(ghost);
    expect(state.playerIds).toContain(state.words[1]?.imposterId ?? "");
    const roles = state.playerIds.map((id) => buildPlayerView(state, id).role);
    expect(roles.filter((role) => role === "imposter")).toHaveLength(1);
  });
});

describe("bot policy", () => {
  it("ends its turn while speaking", () => {
    const c = makeCtx({ n: 4, seed: 51 });
    const clues = onDeadline(setup(c), c);
    const speaker = requiredSpeaker(clues);
    const view = imposter.playerView(clues, speaker, viewCtx(c));
    expect(imposter.bot(view, makeRng(1))).toEqual({ type: "done" });
  });

  it("votes for a candidate it did not cast a vote for", () => {
    const c = makeCtx({ n: 4, seed: 52 });
    const vote = toVotePhase(setup(c), c);
    const me = at(vote.playerIds, 0);
    const view = imposter.playerView(vote, me, viewCtx(c));
    const action = imposter.bot(view, makeRng(2));
    expect(voteTargetOf(action)).toBeDefined();
    expect(view.voteCandidates).toContain(voteTargetOf(action));
  });

  it("guesses its own decoy word on its last chance", () => {
    const c = makeCtx({ n: 4, seed: 53, content: ONE_PAIR });
    let state = toVotePhase(setup(c), c);
    const imp = imposterOf(state);
    for (const [voter, target] of Object.entries(votesCaught(state))) {
      state = onAction(state, voter, { type: "vote", target }, c);
    }
    if (state.phase === "reveal") state = onDeadline(state, c);
    expect(state.phase).toBe("last-chance");

    const view = imposter.playerView(state, imp, viewCtx(c));
    expect(view.decoyWord).not.toBeNull();
    expect(imposter.bot(view, makeRng(3))).toEqual({
      type: "guess",
      text: view.decoyWord,
    });
  });

  it("waits when it has nothing to do", () => {
    const c = makeCtx({ n: 4, seed: 54 });
    const state = setup(c);
    const view = imposter.playerView(state, "p1", viewCtx(c));
    expect(imposter.bot(view, makeRng(4))).toBeNull();
  });

  it("never emits a typing action, even during its own last chance", () => {
    const c = makeCtx({ n: 4, seed: 55, content: ONE_PAIR });
    const state = toLastChance(c);
    const imp = imposterOf(state);
    const actionTypes = state.playerIds.map((id) => {
      const view = imposter.playerView(state, id, viewCtx(c));
      return { id, action: imposter.bot(view, makeRng(5)) };
    });
    for (const { action } of actionTypes) {
      expect(action?.type).not.toBe("typing");
    }
    const impAction = actionTypes.find((a) => a.id === imp)?.action;
    expect(impAction?.type).toBe("guess");
  });
});
