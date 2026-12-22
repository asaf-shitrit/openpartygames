// "Lie for me" (#215): one tap in the write phase locks in an unused house decoy, for half points.
import { describe, expect, it } from "vitest";
import { answersMatch, createRng } from "@opg/sdk";
import type { Fact, FactContent, GameContext } from "@opg/sdk";
import type { PlayerId } from "@opg/protocol";
import {
  POINTS_PER_AUTO_FOOL,
  POINTS_PER_FOOL,
  POINTS_TRUTH,
  buildHostView,
  buildPlayerView,
  onAction,
  onDeadline,
  onPlayerRemoved,
  ronActionSchema,
  setup,
  type RonState,
} from "./index";

type Ctx = GameContext<FactContent>;

const DECOYS = ["kangaroos", "rabbits", "cane toads"];
const EMU = fact("emu", "emus", DECOYS);

function fact(id: string, answer: string, decoys: string[], alternates: string[] = []): Fact {
  return {
    id,
    prompt: `${id} is ____.`,
    answer,
    alternates,
    decoys,
    source: { title: id, url: `https://example.com/${id}` },
  };
}

function makeCtx(opts: { n?: number; items?: Fact[]; seed?: number } = {}): Ctx {
  const players = Array.from({ length: opts.n ?? 4 }, (_, i) => ({
    id: `p${i + 1}`,
    name: `P${i + 1}`,
    avatar: null,
  }));
  return {
    players,
    connectedIds: players.map((p) => p.id),
    rng: createRng(opts.seed ?? 7),
    now: 1000,
    content: { kind: "facts", items: opts.items ?? [EMU] },
  };
}

/** A game on EMU with another fact still to come, so it pays normal points. */
function firstFact(ctx: Ctx): RonState {
  const state = setup(ctx);
  return { ...state, facts: [...state.facts, fact("later", "later", ["x", "y"])] };
}

const auto = (state: RonState, id: PlayerId, ctx: Ctx) =>
  onAction(state, id, ronActionSchema.parse({ type: "auto-lie" }), ctx);
const type = (state: RonState, id: PlayerId, text: string, ctx: Ctx) =>
  onAction(state, id, { type: "lie", text }, ctx);

function vote(state: RonState, id: PlayerId, text: string, ctx: Ctx): RonState {
  const option = state.options?.find((o) => o.text === text);
  if (option === undefined) throw new Error(`no option ${text}`);
  return onAction(state, id, { type: "pick", optionId: option.id }, ctx);
}

function lieOf(state: RonState, id: PlayerId): string {
  const text = state.lies[id];
  if (text === undefined) throw new Error(`${id} has no lie`);
  return text;
}

const ballot = (state: RonState) => (state.options ?? []).map((o) => o.text);

describe("tapping Lie for me", () => {
  it("locks in one of the fact's decoys and clears an earlier rejection", () => {
    const ctx = makeCtx();
    const rejected = type(firstFact(ctx), "p1", "emus", ctx);
    expect(rejected.lieErrors.p1).toBe("truth");
    const state = auto(rejected, "p1", ctx);
    expect(DECOYS).toContain(state.lies.p1);
    expect(state.lieErrors.p1).toBeUndefined();
    expect(buildPlayerView(state, "p1").myLie).toBe(state.lies.p1);
    expect(buildHostView(state).submittedIds).toEqual(["p1"]);
  });

  it("picks the same decoy from the same seed, and not always the first", () => {
    const pickWith = (seed: number) => {
      const ctx = makeCtx({ seed });
      return lieOf(auto(firstFact(ctx), "p1", ctx), "p1");
    };
    const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(seeds.map(pickWith)).toEqual(seeds.map(pickWith));
    expect(new Set(seeds.map(pickWith)).size).toBeGreaterThan(1);
  });

  it("ends the write phase when it was the last lie missing", () => {
    const ctx = makeCtx({ n: 3 });
    let state = type(firstFact(ctx), "p1", "wombats", ctx);
    state = type(state, "p2", "sheep", ctx);
    expect(auto(state, "p3", ctx).phase).toBe("vote");
  });

  it("is a no-op for a second tap, outside the write phase, and for a stranger", () => {
    const ctx = makeCtx();
    const state = auto(firstFact(ctx), "p1", ctx);
    expect(auto(state, "p1", ctx)).toBe(state);
    expect(type(state, "p1", "wombats", ctx)).toBe(state);
    expect(auto(state, "ghost", ctx)).toBe(state);
    const voting = onDeadline(state, ctx);
    expect(auto(voting, "p2", ctx)).toBe(voting);
    const typed = type(state, "p2", "wombats", ctx);
    expect(auto(typed, "p2", ctx)).toBe(typed);
  });

  it("hands every player a different decoy until none are left, then does nothing", () => {
    const ctx = makeCtx({ n: 5 });
    let state = firstFact(ctx);
    for (const id of ["p1", "p2", "p3"]) state = auto(state, id, ctx);
    expect(new Set(Object.values(state.lies))).toEqual(new Set(DECOYS));
    expect(buildPlayerView(state, "p4").canAutoLie).toBe(false);
    expect(auto(state, "p4", ctx)).toBe(state);
  });

  it("never hands out a decoy matching the truth, a typed lie or another decoy handed out", () => {
    const items = [fact("he", "כלב", ["הכלב", "החתול", "סוס", "הסוס", "The Cow!"], ["כלבלב"])];
    for (let seed = 1; seed <= 20; seed += 1) {
      const ctx = makeCtx({ n: 5, items, seed });
      let state = type(setup(ctx), "p1", "חתול", ctx);
      state = type(state, "p2", "cow", ctx);
      state = auto(state, "p3", ctx);
      expect(["סוס", "הסוס"]).toContain(state.lies.p3);
      expect(auto(state, "p4", ctx)).toBe(state);
    }
  });
});

describe("a typed lie that meets an auto-lie", () => {
  it("is rejected with the message any taken lie gets", () => {
    const ctx = makeCtx();
    const state = auto(firstFact(ctx), "p1", ctx);
    const clash = `  The ${lieOf(state, "p1").toUpperCase()}! `;
    const next = type(state, "p2", clash, ctx);
    expect(next.lies.p2).toBeUndefined();
    expect(next.lieErrors.p2).toBe("duplicate");
    const typed = type({ ...firstFact(ctx), lies: { p1: lieOf(state, "p1") } }, "p2", clash, ctx);
    expect(buildPlayerView(next, "p2")).toEqual(buildPlayerView(typed, "p2"));
  });

  it("is rejected across Hebrew's article, whether the first lie was typed or not", () => {
    const ctx = makeCtx({ items: [fact("he", "כלב", ["חתול"])] });
    const autoFirst = auto(setup(ctx), "p1", ctx);
    const typedFirst = type(setup(ctx), "p1", "חתול", ctx);
    expect(type(autoFirst, "p2", "החתול", ctx).lieErrors.p2).toBe("duplicate");
    expect(type(typedFirst, "p2", "החתול", ctx).lieErrors.p2).toBe("duplicate");
  });

  it("leaves a decoy nobody was handed free to type", () => {
    const ctx = makeCtx();
    const state = auto(firstFact(ctx), "p1", ctx);
    const free = DECOYS.find((decoy) => decoy !== state.lies.p1) ?? "";
    expect(type(state, "p2", free, ctx).lies.p2).toBe(free);
  });
});

describe("the ballot", () => {
  it("lists an auto-lie once, as its author's, and tops up with other decoys", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const ctx = makeCtx({ n: 3, seed });
      const state = onDeadline(auto(firstFact(ctx), "p1", ctx), ctx);
      expect(new Set(ballot(state))).toEqual(new Set(["emus", ...DECOYS]));
      expect(ballot(state)).toHaveLength(4);
      const mine = state.options?.find((o) => o.authorId === "p1");
      expect(mine?.text).toBe(state.lies.p1);
      expect(mine?.isDecoy).toBeUndefined();
    }
  });

  it("does not top up with a decoy that matches a lie but for Hebrew's article", () => {
    const ctx = makeCtx({ n: 3, items: [fact("he", "כלב", ["החתול", "סוס", "פרה"])] });
    const state = onDeadline(type(setup(ctx), "p1", "חתול", ctx), ctx);
    expect(ballot(state).filter((text) => answersMatch(text, "חתול"))).toEqual(["חתול"]);
  });

  it("does not let the author vote for it", () => {
    const ctx = makeCtx({ n: 3 });
    const state = onDeadline(auto(firstFact(ctx), "p1", ctx), ctx);
    expect(vote(state, "p1", lieOf(state, "p1"), ctx)).toBe(state);
    expect(buildPlayerView(state, "p1").options?.filter((o) => o.mine)).toHaveLength(1);
  });
});

describe("points", () => {
  /** p1 taps Lie for me and finds the truth, p2 types a lie; p2 and p3 fall for p1's, p4 for p2's. */
  function reveal(start: (ctx: Ctx) => RonState): RonState {
    const ctx = makeCtx();
    let state = auto(start(ctx), "p1", ctx);
    state = onDeadline(type(state, "p2", "wombats", ctx), ctx);
    const autoLie = lieOf(state, "p1");
    state = vote(state, "p1", "emus", ctx);
    state = vote(state, "p2", autoLie, ctx);
    state = vote(state, "p3", autoLie, ctx);
    return vote(state, "p4", "wombats", ctx);
  }

  it.each([
    ["an ordinary fact", firstFact, 1],
    ["the last fact", setup, 2],
  ])("pays half per fooled player on %s, and shows what it paid", (_name, start, times) => {
    const state = reveal(start);
    expect(POINTS_PER_AUTO_FOOL * 2).toBe(POINTS_PER_FOOL);
    expect(state.pointsThisFact).toEqual({
      p1: times * (POINTS_TRUTH + 2 * POINTS_PER_AUTO_FOOL),
      p2: times * POINTS_PER_FOOL,
      p3: 0,
      p4: 0,
    });
    const shown = buildHostView(state).reveal?.lies.find((lie) => lie.authorId === "p1");
    expect(shown?.fooledIds).toEqual(["p2", "p3"]);
    expect(shown?.points).toBe(times * 2 * POINTS_PER_AUTO_FOOL);
  });

  it("prints no points for a house decoy, which pays nobody", () => {
    const ctx = makeCtx({ n: 3 });
    let state = onDeadline(firstFact(ctx), ctx);
    for (const id of ["p1", "p2", "p3"]) state = vote(state, id, "rabbits", ctx);
    expect(state.reveal?.lies).toMatchObject([{ authorId: null, points: 0 }]);
  });

  it("pays full points again on the next fact", () => {
    const ctx = makeCtx({ n: 3 });
    let state = onDeadline(reveal(firstFact), ctx);
    expect(state.phase).toBe("write");
    expect(state.autoLieIds).toEqual([]);
    state = onDeadline(type(state, "p1", "wombats", ctx), ctx);
    state = onDeadline(vote(state, "p2", "wombats", ctx), ctx);
    expect(state.reveal?.lies[0]?.points).toBe(2 * POINTS_PER_FOOL);
  });
});

describe("secrecy before the reveal", () => {
  const others = ["p2", "p3", "p4"];

  it("puts no decoy text in any view while writing, except a player's own lie", () => {
    const ctx = makeCtx();
    const before = firstFact(ctx);
    const after = auto(before, "p1", ctx);
    const views = [
      buildHostView(before),
      buildHostView(after),
      ...["p1", ...others].map((id) => buildPlayerView(before, id)),
      ...others.map((id) => buildPlayerView(after, id)),
      { ...buildPlayerView(after, "p1"), myLie: null },
    ];
    for (const view of views) {
      for (const decoy of DECOYS) expect(JSON.stringify(view)).not.toContain(decoy);
    }
  });

  it("offers the button as a bare boolean, on the player view alone", () => {
    const ctx = makeCtx();
    const state = auto(firstFact(ctx), "p1", ctx);
    expect(buildPlayerView(state, "p1").canAutoLie).toBe(false);
    expect(buildPlayerView(state, "p2").canAutoLie).toBe(true);
    expect(buildHostView(state)).not.toHaveProperty("canAutoLie");
    expect(buildPlayerView(onDeadline(state, ctx), "p2").canAutoLie).toBe(false);
  });

  it("shows every screen the same thing as if the lie had been typed", () => {
    const start = auto(firstFact(makeCtx()), "p1", makeCtx());
    const typed: RonState = { ...start, autoLieIds: [] };
    const voting = [start, typed].map((state) => onDeadline(state, makeCtx()));
    for (const [a, b] of [[start, typed], voting]) {
      if (a === undefined || b === undefined) throw new Error("missing state");
      expect(buildHostView(a)).toEqual(buildHostView(b));
      for (const id of ["p1", ...others]) expect(buildPlayerView(a, id)).toEqual(buildPlayerView(b, id));
    }
  });

  it("offers a top-up decoy and an auto-lie to voters in the same shape", () => {
    const ctx = makeCtx();
    const state = onDeadline(auto(firstFact(ctx), "p1", ctx), ctx);
    for (const option of buildHostView(state).options ?? [])
      expect(Object.keys(option)).toEqual(["id", "text"]);
    for (const option of buildPlayerView(state, "p2").options ?? [])
      expect(Object.keys(option)).toEqual(["id", "text", "mine"]);
  });
});

describe("a player removed after an auto-lie", () => {
  it("frees the decoy while writing", () => {
    const ctx = makeCtx({ n: 5 });
    let state = firstFact(ctx);
    for (const id of ["p1", "p2", "p3"]) state = auto(state, id, ctx);
    const freed = lieOf(state, "p1");
    state = onPlayerRemoved(state, "p1", ctx);
    expect(state.autoLieIds).toEqual(["p2", "p3"]);
    expect(buildPlayerView(state, "p4").canAutoLie).toBe(true);
    expect(auto(state, "p4", ctx).lies.p4).toBe(freed);
  });

  it("keeps the option on the ballot during the vote, paying nobody", () => {
    const ctx = makeCtx();
    let state = onDeadline(auto(firstFact(ctx), "p1", ctx), ctx);
    const text = lieOf(state, "p1");
    state = onPlayerRemoved(state, "p1", ctx);
    expect(ballot(state)).toContain(text);
    for (const id of ["p2", "p3", "p4"]) state = vote(state, id, text, ctx);
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.lies).toEqual([]);
    expect(state.pointsThisFact).toEqual({ p2: 0, p3: 0, p4: 0 });
  });

  it("takes the lie off the reveal and leaves everyone else's points alone", () => {
    const ctx = makeCtx({ n: 3 });
    let state = type(auto(firstFact(ctx), "p1", ctx), "p2", "wombats", ctx);
    state = onDeadline(state, ctx);
    state = vote(state, "p1", "wombats", ctx);
    state = vote(state, "p2", lieOf(state, "p1"), ctx);
    state = vote(state, "p3", "wombats", ctx);
    const after = onPlayerRemoved(state, "p1", ctx);
    expect(after.reveal?.lies.map((lie) => lie.authorId)).toEqual(["p2"]);
    expect(after.pointsThisFact).toEqual({ p2: 2 * POINTS_PER_FOOL, p3: 0 });
  });
});

describe("a room saved before Lie for me existed", () => {
  it("loads mid-write, offers the button and pays old lies in full", () => {
    const ctx = makeCtx({ n: 3 });
    const { autoLieIds: _none, ...saved } = type(firstFact(ctx), "p1", "wombats", ctx);
    let state: RonState = JSON.parse(JSON.stringify(saved));
    expect(state).not.toHaveProperty("autoLieIds");
    expect(buildPlayerView(state, "p2").canAutoLie).toBe(true);
    state = onDeadline(auto(state, "p2", ctx), ctx);
    state = onDeadline(vote(state, "p3", "wombats", ctx), ctx);
    expect(state.pointsThisFact.p1).toBe(POINTS_PER_FOOL);
  });

  it("loads mid-vote, and survives a kick there", () => {
    const ctx = makeCtx({ n: 3 });
    const { autoLieIds: _none, ...saved } = onDeadline(type(firstFact(ctx), "p1", "wombats", ctx), ctx);
    let state: RonState = onPlayerRemoved(saved, "p3", ctx);
    state = onDeadline(vote(state, "p2", "wombats", ctx), ctx);
    expect(state.pointsThisFact).toEqual({ p1: POINTS_PER_FOOL, p2: 0 });
  });
});
