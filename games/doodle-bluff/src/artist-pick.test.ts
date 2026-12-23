// The Artist's Pick: the artist's favourite fake title, chosen while everyone else votes. It must
// never hold the vote up, never pay, and never be visible to anybody else before the reveal.
import { describe, expect, it } from "vitest";
import { createRng } from "@opg/sdk";
import type { DrawingPromptContent, GameContext } from "@opg/sdk";
import type { PlayerId } from "@opg/protocol";
import { doodleBluffAwards } from "./awards";
import {
  bot,
  doodleActionSchema,
  drawingIdOf,
  onAction,
  onDeadline,
  onPlayerRemoved,
  onPlayersChanged,
  setup,
  type DoodleOption,
  type DoodleState,
} from "./index";
import { roundRecordOf } from "./rules";
import { buildHostView, buildPlayerView } from "./views";

type Ctx = GameContext<DrawingPromptContent>;

const CONTENT: DrawingPromptContent = {
  kind: "drawing-prompts",
  items: Array.from({ length: 24 }, (_, i) => ({
    id: `prompt-${i}`,
    prompt: `drawing number ${i}`,
    houseTitles: [`house ${i} a`, `house ${i} b`, `house ${i} c`, `house ${i} d`],
  })),
};

function makeCtx(): Ctx {
  const players = Array.from({ length: 4 }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, avatar: null }));
  return { players, connectedIds: players.map((p) => p.id), rng: createRng(7), now: 1000, content: CONTENT };
}

function without(ctx: Ctx, playerId: PlayerId): Ctx {
  const players = ctx.players.filter((p) => p.id !== playerId);
  return { ...ctx, players, connectedIds: players.map((p) => p.id) };
}

function artistOf(state: DoodleState): PlayerId {
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined) throw new Error("no drawing on stage");
  return drawing.artistId;
}

/** A game with its first drawing up for the vote, `titled` of the others having written one. */
function voting(titled = 3) {
  const ctx = makeCtx();
  let state = setup(ctx);
  for (const { id } of ctx.players) {
    for (const slot of [0, 1] as const) {
      const drawingId = drawingIdOf(id, slot);
      state = onAction(state, id, { type: "strokes", drawingId, from: 0, strokes: [{ c: 0, d: 9, g: 0, p: [1, 1, 2, 2] }] }, ctx);
      state = onAction(state, id, { type: "doodle-done", drawingId }, ctx);
    }
  }
  const artist = artistOf(state);
  const others = ctx.players.map((p) => p.id).filter((id) => id !== artist);
  for (const id of others.slice(0, titled)) state = onAction(state, id, { type: "title", text: `bluff by ${id}` }, ctx);
  if (state.phase === "title") state = onDeadline(state, ctx);
  if (state.phase !== "vote") throw new Error(`expected a vote, got ${state.phase}`);
  return { ctx, state, artist, others };
}

function optionWhere(state: DoodleState, test: (option: DoodleOption) => boolean): DoodleOption {
  const option = state.options?.find(test);
  if (option === undefined) throw new Error("no such option");
  return option;
}

const authored = (state: DoodleState) => optionWhere(state, (o) => o.authorId !== null);
const house = (state: DoodleState) => optionWhere(state, (o) => o.isHouse === true);
const truth = (state: DoodleState) => optionWhere(state, (o) => o.isTruth);

function pick(state: DoodleState, playerId: PlayerId, optionId: string, ctx: Ctx): DoodleState {
  return onAction(state, playerId, { type: "artist-pick", optionId }, ctx);
}

function voteTruth(state: DoodleState, voters: readonly PlayerId[], ctx: Ctx): DoodleState {
  return voters.reduce((next, id) => onAction(next, id, { type: "vote", optionId: truth(state).id }, ctx), state);
}

function pickedIn(state: DoodleState) {
  return (state.reveal?.titles ?? []).filter((title) => title.picked === true);
}

describe("making the pick", () => {
  it("takes the artist's favourite, then locks it in", () => {
    const { ctx, state, artist } = voting();
    const [first, second] = buildPlayerView(state, artist).artistPick?.options ?? [];
    if (first === undefined || second === undefined) throw new Error("need two fakes");
    const picked = pick(state, artist, first.id, ctx);
    expect(buildPlayerView(picked, artist).artistPick?.pickedId).toBe(first.id);
    expect(pick(picked, artist, second.id, ctx)).toBe(picked);
  });

  it("ignores the truth, an unknown title, and anybody but the artist", () => {
    const { ctx, state, artist, others } = voting();
    expect(pick(state, artist, truth(state).id, ctx)).toBe(state);
    expect(pick(state, artist, "o99", ctx)).toBe(state);
    for (const id of [...others, "stranger"]) expect(pick(state, id, authored(state).id, ctx)).toBe(state);
  });

  it("ignores a pick outside the vote", () => {
    const { ctx, state, artist, others } = voting();
    const revealed = voteTruth(state, others, ctx);
    expect(revealed.phase).toBe("reveal");
    expect(pick(revealed, artist, authored(state).id, ctx)).toBe(revealed);
    const titling: DoodleState = { ...state, phase: "title" };
    expect(pick(titling, artist, authored(state).id, ctx)).toBe(titling);
  });

  it("parses on the wire, and refuses an empty or oversized id", () => {
    expect(doodleActionSchema.safeParse({ type: "artist-pick", optionId: "o1" }).success).toBe(true);
    expect(doodleActionSchema.safeParse({ type: "artist-pick", optionId: "" }).success).toBe(false);
    expect(doodleActionSchema.safeParse({ type: "artist-pick", optionId: "o".repeat(65) }).success).toBe(false);
  });

  it("starts the next drawing with no pick", () => {
    const { ctx, state, artist, others } = voting();
    const next = onDeadline(voteTruth(pick(state, artist, authored(state).id, ctx), others, ctx), ctx);
    expect(next.phase).toBe("title");
    expect(next.artistPickOptionId).toBeNull();
  });
});

describe("the vote never waits for the pick", () => {
  it("closes once every voter is in, with no pick made", () => {
    const { ctx, state, others } = voting();
    const closed = voteTruth(state, others, ctx);
    expect(closed.phase).toBe("reveal");
    expect(pickedIn(closed)).toEqual([]);
  });

  it("stays open after a pick while a voter is outstanding, on the same deadline", () => {
    const { ctx, state, artist, others } = voting();
    const oneMissing = voteTruth(state, others.slice(1), ctx);
    const picked = pick(oneMissing, artist, authored(state).id, { ...ctx, now: ctx.now + 5000 });
    expect(picked.phase).toBe("vote");
    expect(picked.deadline).toBe(state.deadline);
  });

  it("does not change the left-player grace when only an absent voter is missing", () => {
    const { ctx, state, artist, others } = voting();
    const [absent, ...present] = others;
    if (absent === undefined) throw new Error("need a voter");
    const away = { ...ctx, connectedIds: ctx.connectedIds.filter((id) => id !== absent) };
    const waiting = onPlayersChanged(voteTruth(state, present, ctx), away);
    expect(waiting.deadline).toBeLessThan(state.deadline ?? 0);
    expect(pick(waiting, artist, authored(state).id, away).deadline).toBe(waiting.deadline);
  });
});

describe("secrecy before the reveal", () => {
  it("changes nothing any voter or the host can see", () => {
    const { ctx, state, artist, others } = voting();
    const partway = voteTruth(state, others.slice(1), ctx);
    const picked = pick(partway, artist, authored(state).id, ctx);
    expect(picked).not.toBe(partway);
    // The host view is also what every phone gets in a phones-only room.
    expect(JSON.stringify(buildHostView(picked))).toBe(JSON.stringify(buildHostView(partway)));
    for (const id of others) {
      expect(JSON.stringify(buildPlayerView(picked, id))).toBe(JSON.stringify(buildPlayerView(partway, id)));
      expect(buildPlayerView(picked, id).artistPick).toBeNull();
    }
  });

  it("lists the fakes in ballot order as bare text: no truth, no author, no house mark", () => {
    const { state, artist } = voting(1);
    const fakes = (state.options ?? []).filter((o) => !o.isTruth).map(({ id, text }) => ({ id, text }));
    expect(house(state)).toBeDefined();
    expect(buildPlayerView(state, artist).artistPick).toStrictEqual({ options: fakes, pickedId: null });
  });

  it("gives the artist no list outside the vote, or with no fakes on the ballot", () => {
    const { ctx, state, artist, others } = voting();
    expect(buildPlayerView(voteTruth(state, others, ctx), artist).artistPick).toBeNull();
    expect(buildPlayerView({ ...state, options: [truth(state)] }, artist).artistPick).toBeNull();
  });
});

describe("in the reveal", () => {
  it("marks the picked title and pays nobody for it", () => {
    const { ctx, state, artist, others } = voting();
    const favourite = authored(state);
    const plain = voteTruth(state, others, ctx);
    const stamped = voteTruth(pick(state, artist, favourite.id, ctx), others, ctx);
    expect(pickedIn(stamped).map((title) => title.optionId)).toEqual([favourite.id]);
    expect(stamped.scores).toEqual(plain.scores);
    expect(stamped.pointsThisRound).toEqual(plain.pointsThisRound);
    expect(buildHostView(stamped).reveal).toEqual(stamped.reveal);
  });

  it("tells a picked house title even though it fooled nobody, and credits no one", () => {
    const { ctx, state, artist, others } = voting(1);
    const stamped = voteTruth(pick(state, artist, house(state).id, ctx), others, ctx);
    expect(pickedIn(stamped)).toEqual([
      { optionId: house(state).id, text: house(state).text, authorId: null, fooledIds: [], points: 0, picked: true },
    ]);
    const record = roundRecordOf(stamped);
    if (record === null) throw new Error("no record");
    expect(doodleBluffAwards({ ...stamped, history: [record, record] }).some((a) => a.id === "muse")).toBe(false);
  });
});

describe("somebody leaves", () => {
  it("drops the pick with the artist, mid-vote", () => {
    const { ctx, state, artist, others } = voting();
    const left = onPlayerRemoved(pick(state, artist, authored(state).id, ctx), artist, without(ctx, artist));
    expect(left.phase).toBe("vote");
    expect(pick(left, artist, authored(state).id, without(ctx, artist))).toBe(left);
    const closed = voteTruth(left, others, without(ctx, artist));
    expect(closed.phase).toBe("reveal");
    expect(pickedIn(closed)).toEqual([]);
  });

  it("keeps the pick when its author leaves mid-vote, without telling the artist whose it was", () => {
    const { ctx, state, artist, others } = voting();
    const favourite = authored(state);
    const author = favourite.authorId ?? "";
    const picked = pick(state, artist, favourite.id, ctx);
    const left = onPlayerRemoved(picked, author, without(ctx, author));
    expect(buildPlayerView(left, artist).artistPick).toEqual(buildPlayerView(picked, artist).artistPick);
    const closed = voteTruth(left, others.filter((id) => id !== author), without(ctx, author));
    expect(pickedIn(closed)).toMatchObject([{ optionId: favourite.id, authorId: null, authorLeft: true }]);
  });

  it.each(["artist", "author"] as const)("keeps the stamp when the %s leaves mid-reveal", (who) => {
    const { ctx, state, artist, others } = voting();
    const favourite = authored(state);
    const revealed = voteTruth(pick(state, artist, favourite.id, ctx), others, ctx);
    const gone = who === "artist" ? artist : (favourite.authorId ?? "");
    const left = onPlayerRemoved(revealed, gone, without(ctx, gone));
    expect(left.reveal).toEqual(revealed.reveal);
    expect(roundRecordOf(left)?.titles.filter((title) => title.picked === true)).toHaveLength(1);
  });
});

describe("a game saved before the pick existed", () => {
  it("loads mid-vote, offers the pick, and plays on", () => {
    const { ctx, state, artist, others } = voting();
    const { artistPickOptionId: _, ...old } = state;
    const saved: DoodleState = JSON.parse(JSON.stringify(old));
    expect("artistPickOptionId" in saved).toBe(false);
    expect(buildPlayerView(saved, artist).artistPick?.pickedId).toBeNull();
    expect(pickedIn(voteTruth(saved, others, ctx))).toEqual([]);
    const picked = pick(saved, artist, authored(saved).id, ctx);
    expect(pickedIn(voteTruth(picked, others, ctx))).toHaveLength(1);
    expect(JSON.parse(JSON.stringify(picked))).toEqual(picked);
  });
});

describe("bot artist", () => {
  it("picks one of the fakes once, then has nothing to do", () => {
    const { ctx, state, artist } = voting();
    const action = bot(buildPlayerView(state, artist), ctx.rng);
    if (action?.type !== "artist-pick") throw new Error("expected a pick");
    const picked = onAction(state, artist, action, ctx);
    expect(picked).not.toBe(state);
    expect(bot(buildPlayerView(picked, artist), ctx.rng)).toBeNull();
  });
});
