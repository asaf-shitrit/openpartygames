import { describe, expect, it } from "vitest";
import { graceTapRound, tapGame, tapGameDealing, tapGameNoTv, TAP_POINTS, TAP_ROUND_MS, TAP_ROUNDS } from "./fixtures/tap-game";
import type { TapAction, TapHostView, TapPlayerView, TapState } from "./fixtures/tap-game";
import { pullInDeadline } from "./grace";
import {
  createMemoryContentSource,
  minutesMatchLength,
  phaseLengths,
  phasesGivenBack,
  runBotPlaythrough,
  startGamesInARow,
  viewsOfPlaythrough,
} from "./testing";
import type { AnyGame, FactContent, GameDefinition, WordPairContent } from "./types";

const wordPairs: WordPairContent = {
  kind: "word-pairs",
  items: [
    { crew: "giraffe", decoy: "zebra" },
    { crew: "otter", decoy: "beaver" },
  ],
};

// A tap game whose bots never act, so the playthrough must run to the round deadlines.
const waitingTap: AnyGame = {
  ...tapGame,
  id: "tap-wait",
  name: "Waiting Tap",
  bot: () => null,
};

// A game with no bots, no deadlines and no end: the playthrough has to give up.
const stuckTap: AnyGame = {
  ...tapGame,
  id: "tap-stuck",
  name: "Stuck Tap",
  bot: () => null,
  nextDeadline: () => null,
  isOver: () => false,
};

describe("runBotPlaythrough", () => {
  it("plays the fixture to completion with 3 players", () => {
    const result = runBotPlaythrough({
      game: tapGame,
      content: wordPairs,
      players: 3,
      seed: 1,
    });
    expect(result.finished).toBe(true);
    expect(result.steps).toBeGreaterThan(0);
    expect(Object.keys(result.scores)).toHaveLength(3);
    for (const score of Object.values(result.scores)) {
      expect(score).toBe(TAP_ROUNDS * TAP_POINTS);
    }
    expect(result.winnerIds).toHaveLength(3);
    expect(result.awards).toEqual([]);
    expect(result.rejoinedPlayerId).toBeNull();
    expect(result.log.length).toBeGreaterThan(0);
  });

  it("plays the fixture to completion with 8 players", () => {
    const result = runBotPlaythrough({
      game: tapGame,
      content: wordPairs,
      players: 8,
      seed: 2,
    });
    expect(result.finished).toBe(true);
    expect(Object.keys(result.scores)).toHaveLength(8);
    for (const score of Object.values(result.scores)) {
      expect(score).toBe(TAP_ROUNDS * TAP_POINTS);
    }
    expect(result.winnerIds).toHaveLength(8);
  });

  it("disconnectRejoin keeps the seat, id and score of bot 2", () => {
    const result = runBotPlaythrough({
      game: tapGame,
      content: wordPairs,
      players: 4,
      seed: 3,
      disconnectRejoin: true,
    });
    expect(result.finished).toBe(true);
    expect(result.rejoinedPlayerId).not.toBeNull();
    expect(Object.keys(result.scores)).toHaveLength(4);
    expect(result.log.some((line) => line.includes("rejoined"))).toBe(true);
    expect(result.log.some((line) => line.includes("disconnected"))).toBe(true);
  });

  it("respects maxSteps", () => {
    const result = runBotPlaythrough({
      game: tapGame,
      content: wordPairs,
      players: 3,
      seed: 4,
      maxSteps: 2,
    });
    expect(result.steps).toBeLessThanOrEqual(2);
    expect(result.finished).toBe(false);
  });

  it("advances the clock to the deadline when no bot acts", () => {
    const result = runBotPlaythrough({
      game: waitingTap,
      content: wordPairs,
      players: 3,
      seed: 6,
    });
    expect(result.finished).toBe(true);
    expect(result.steps).toBe(TAP_ROUNDS);
  });

  it("stops when neither a bot nor a deadline can move the game", () => {
    const result = runBotPlaythrough({
      game: stuckTap,
      content: wordPairs,
      players: 3,
      seed: 7,
      maxSteps: 10,
    });
    expect(result.finished).toBe(false);
    expect(result.steps).toBeLessThanOrEqual(10);
    expect(result.log.some((line) => line.includes("stopping"))).toBe(true);
  });

  it("throws when the room cannot start the game", () => {
    expect(() =>
      runBotPlaythrough({
        game: tapGame,
        content: wordPairs,
        players: 2,
        seed: 5,
      }),
    ).toThrow(/did not request content/);
  });

  it("throws when a TV-only game is asked to start in a no-TV room", () => {
    expect(() =>
      runBotPlaythrough({
        game: tapGame,
        content: wordPairs,
        players: 3,
        seed: 8,
        sharedScreen: false,
      }),
    ).toThrow(/plays on a shared screen/);
  });

  it("says hello as the host in a shared-screen room", () => {
    const result = runBotPlaythrough({
      game: tapGame,
      content: wordPairs,
      players: 3,
      seed: 9,
    });
    expect(result.finished).toBe(true);
    expect(result.hostConnected).toBe(true);
  });

  it("finishes a no-TV room with no host socket ever connected", () => {
    const result = runBotPlaythrough({
      game: tapGameNoTv,
      content: wordPairs,
      players: 3,
      seed: 10,
      sharedScreen: false,
    });
    expect(result.finished).toBe(true);
    expect(result.hostConnected).toBe(false);
  });

  it("throws when a no-TV player's stage is not the host view", () => {
    // Impure on purpose: each hostView call differs, so the stage a player reads can
    // never match the host view read a moment later.
    let calls = 0;
    const drifting: typeof tapGameNoTv = {
      ...tapGameNoTv,
      id: "tap-drift",
      hostView: (state, meta) => ({ ...tapGameNoTv.hostView(state, meta), calls: calls++ }),
    };
    expect(() =>
      runBotPlaythrough({
        game: drifting,
        content: wordPairs,
        players: 3,
        seed: 11,
        sharedScreen: false,
      }),
    ).toThrow("stage is not the host view (sharedScreen=false)");
  });

  // stage is additive on ActiveGameView; bots only ever read `view`, so a no-TV
  // room should play out exactly like a shared-screen one.
  for (const players of [3, 8]) {
    for (const sharedScreen of [true, false]) {
      it(`finishes a ${players}-player game with a disconnect and rejoin (sharedScreen=${sharedScreen})`, () => {
        const result = runBotPlaythrough({
          game: sharedScreen ? tapGame : tapGameNoTv,
          content: wordPairs,
          players,
          seed: 100 + players,
          disconnectRejoin: true,
          sharedScreen,
        });
        expect(result.finished).toBe(true);
        expect(Object.keys(result.scores)).toHaveLength(players);
        expect(result.rejoinedPlayerId).not.toBeNull();
        expect(result.hostConnected).toBe(sharedScreen);
      });
    }
  }
});

describe("createMemoryContentSource", () => {
  const facts: FactContent = {
    kind: "facts",
    items: [
      {
        id: "f1",
        prompt: "The ____ is blue.",
        answer: "sky",
        alternates: [],
        decoys: [],
        source: { title: "Example", url: "https://example.com" },
      },
    ],
  };

  const source = createMemoryContentSource([
    {
      meta: {
        id: "wp",
        name: "Word Pairs",
        kind: "word-pairs",
        rating: "family",
        language: "en",
        itemCount: wordPairs.items.length,
      },
      content: wordPairs,
    },
    {
      meta: {
        id: "fx",
        name: "Facts",
        kind: "facts",
        rating: "teen",
        language: "en",
        itemCount: facts.items.length,
      },
      content: facts,
    },
  ]);

  it("lists every pack", async () => {
    const packs = await source.listPacks();
    expect(packs.map((p) => p.id)).toEqual(["wp", "fx"]);
  });

  it("loads and merges only the requested packs of the right kind", async () => {
    const loaded = await source.loadContent("word-pairs", ["wp"]);
    expect(loaded.kind).toBe("word-pairs");
    expect(loaded.items).toHaveLength(2);

    const empty = await source.loadContent("word-pairs", ["fx"]);
    expect(empty.items).toHaveLength(0);
  });

  it("loads fact packs by kind", async () => {
    const loaded = await source.loadContent("facts", ["fx", "wp"]);
    expect(loaded.kind).toBe("facts");
    expect(loaded.items).toHaveLength(1);
  });

  it("loads superlative packs by kind", async () => {
    const superlatives = createMemoryContentSource([
      {
        meta: {
          id: "mlt",
          name: "Everyday",
          kind: "superlatives",
          rating: "family",
          language: "en",
          itemCount: 1,
        },
        content: {
          kind: "superlatives",
          items: [{ id: "cats", prompt: "adopt a dozen cats" }],
        },
      },
    ]);
    const loaded = await superlatives.loadContent("superlatives", ["mlt"]);
    expect(loaded).toEqual({
      kind: "superlatives",
      items: [{ id: "cats", prompt: "adopt a dozen cats" }],
    });
  });

  it("returns an empty kind payload when no packs match", async () => {
    const loaded = await source.loadContent("facts", []);
    expect(loaded).toEqual({ kind: "facts", items: [] });
  });
});

describe("minutesMatchLength", () => {
  it("accepts minutes within 20% of the nominal length, either side", () => {
    expect(minutesMatchLength(10, 10 * 60_000)).toBe(true);
    expect(minutesMatchLength(12, 10 * 60_000)).toBe(true);
    expect(minutesMatchLength(8, 10 * 60_000)).toBe(true);
  });

  it("rejects minutes further than 20% from the nominal length", () => {
    expect(minutesMatchLength(13, 10 * 60_000)).toBe(false);
    expect(minutesMatchLength(7, 10 * 60_000)).toBe(false);
    expect(minutesMatchLength(5, 15 * 60_000)).toBe(false);
  });
});

describe("startGamesInARow", () => {
  it("returns the state of every game the room started", () => {
    const states = startGamesInARow({ game: tapGameDealing, content: wordPairs, players: 3, seed: 1, games: 3 });
    expect(states.map((state) => new Set(state.dealt))).toEqual(
      Array.from({ length: 3 }, () => new Set(["giraffe", "otter"])),
    );
  });

  it("throws when a game cannot start", () => {
    const empty: WordPairContent = { kind: "word-pairs", items: [] };
    expect(() =>
      startGamesInARow({ game: tapGame, content: empty, players: 3, seed: 1, games: 2 }),
    ).toThrow("game 2 did not start");
  });
});

describe("viewsOfPlaythrough", () => {
  it("collects the host and player views, up to the last round", () => {
    const views = viewsOfPlaythrough({ game: tapGame, content: wordPairs, players: 3, seed: 1 });
    expect(views.some((view) => view.includes("tappedIds"))).toBe(true);
    expect(views.some((view) => view.includes("myScore"))).toBe(true);
    expect(views.some((view) => view.includes(`"round":${TAP_ROUNDS}`))).toBe(true);
  });

  it("throws when the game never finishes", () => {
    expect(() =>
      viewsOfPlaythrough({ game: stuckTap, content: wordPairs, players: 3, seed: 1 }),
    ).toThrow("tap-stuck did not finish");
  });
});

interface Phased extends TapState {
  phase: string;
}

/** The tap game's state with its round named, so each round is a phase of its own. */
function named(state: TapState): Phased {
  return { ...state, phase: `round-${state.round}` };
}

describe("phaseLengths", () => {
  type TapDefinition<S> = GameDefinition<S, TapAction, TapHostView, TapPlayerView, WordPairContent>;
  const phasedTap: TapDefinition<Phased> = {
    ...tapGame,
    setup: (ctx) => named(tapGame.setup(ctx)),
    onAction: (state, id, action, ctx) => named(tapGame.onAction(state, id, action, ctx)),
    onDeadline: (state, ctx) => named(tapGame.onDeadline(state, ctx)),
    onPlayerRemoved: (state) => state,
    onPlayersChanged: undefined,
    nextAfterMs: (state) => (state.round === 2 ? 3000 : null),
  };
  const base = { content: wordPairs, players: 3, seed: 1 };

  it("lists each phase once, with its timer and its beat", () => {
    expect(phaseLengths({ ...base, game: phasedTap })).toEqual([
      { phase: "round-1", ms: TAP_ROUND_MS, nextMs: null },
      { phase: "round-2", ms: TAP_ROUND_MS, nextMs: 3000 },
      { phase: "round-3", ms: TAP_ROUND_MS, nextMs: null },
    ]);
  });

  it("hands the game the options it was given, and says when a phase has no timer", () => {
    const untimed: typeof phasedTap = {
      ...phasedTap,
      setup: (ctx) => ({ ...named(tapGame.setup(ctx)), phase: ctx.options?.pace ?? "none", deadline: null }),
    };
    expect(phaseLengths({ ...base, game: untimed, options: { pace: "relaxed" } })[0]).toEqual({
      phase: "relaxed",
      ms: null,
      nextMs: null,
    });
  });

  it("throws when the game never finishes", () => {
    const stuck: typeof phasedTap = { ...phasedTap, bot: () => null, nextDeadline: () => null };
    expect(() => phaseLengths({ ...base, game: stuck })).toThrow("did not finish");
  });
});

describe("phasesGivenBack", () => {
  const graceTap: GameDefinition<Phased, TapAction, TapHostView, TapPlayerView, WordPairContent> = {
    ...tapGame,
    setup: (ctx) => named(tapGame.setup(ctx)),
    onAction: (state, id, action, ctx) => named(tapGame.onAction(state, id, action, ctx)),
    onDeadline: (state, ctx) => named(tapGame.onDeadline(state, ctx)),
    onPlayerRemoved: (state) => state,
    onPlayersChanged: graceTapRound,
  };
  const base = { content: wordPairs, players: 3, seed: 1 };

  it("lists the phases whose timer a drop shortens", () => {
    expect(phasesGivenBack({ ...base, game: graceTap })).toEqual(["round-1", "round-2", "round-3"]);
    expect(phasesGivenBack({ ...base, game: { ...graceTap, onPlayersChanged: undefined } })).toEqual([]);
  });

  it("throws when a returning player does not get the time back", () => {
    const stingy: typeof graceTap = {
      ...graceTap,
      onPlayersChanged: (state, ctx) => (ctx.connectedIds.length < 3 ? pullInDeadline(state, ctx.now) : state),
    };
    expect(() => phasesGivenBack({ ...base, game: stingy })).toThrow(
      /round-1: due at 10000, 8000 once \S+ dropped at 0, 8000 after they came back/,
    );
  });

  it("throws when a return after the shortened timer ran out opens the phase again", () => {
    const reopening: typeof graceTap = {
      ...graceTap,
      onPlayersChanged: (state, ctx) =>
        ctx.connectedIds.length < 3
          ? pullInDeadline(state, ctx.now)
          : { ...state, deadline: state.graceRestore?.to ?? state.deadline, graceRestore: undefined },
    };
    expect(() => phasesGivenBack({ ...base, game: reopening })).toThrow(
      /round-1: over at 8000 without \S+, and open until 10000 once they came back then/,
    );
  });

  it("throws when the game never finishes", () => {
    const stuck: typeof graceTap = { ...graceTap, bot: () => null, nextDeadline: () => null };
    expect(() => phasesGivenBack({ ...base, game: stuck })).toThrow("did not finish");
  });
});
