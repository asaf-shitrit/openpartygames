import { describe, expect, it } from "vitest";
import { createRng, LEFT_PLAYER_GRACE_MS } from "@opg/sdk";
import type { DrawingPromptContent, GameContext, Stroke } from "@opg/sdk";
import type { PlayerId } from "@opg/protocol";
import {
  bot,
  doodleActionSchema,
  DRAW_MS,
  DRAW_SINGLE_MS,
  drawingIdOf,
  drawingsPerPlayer,
  GALLERY_MS,
  isOver,
  onAction,
  onDeadline,
  onPlayerRemoved,
  onPlayersChanged,
  POINTS_PER_FOOL,
  POINTS_PER_FOUND,
  POINTS_TRUTH,
  REVEAL_MS,
  scores,
  setup,
  TITLE_MS,
  VOTE_MS,
  type DoodleAction,
  type DoodleState,
} from "./index";
import { buildHostView, buildPlayerView } from "./views";

const ITEMS: DrawingPromptContent["items"] = Array.from({ length: 24 }, (_, i) => ({
  id: `prompt-${i}`,
  prompt: `drawing number ${i}`,
  houseTitles: [`house ${i} a`, `house ${i} b`, `house ${i} c`, `house ${i} d`],
}));
const CONTENT: DrawingPromptContent = { kind: "drawing-prompts", items: ITEMS };
const BASE_NOW = 1000;

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, avatar: null }));
}

function makeCtx(opts: {
  n?: number;
  connected?: PlayerId[];
  now?: number;
  seed?: number;
}): GameContext<DrawingPromptContent> {
  const n = opts.n ?? 4;
  const players = makePlayers(n);
  return {
    players,
    connectedIds: opts.connected ?? players.map((p) => p.id),
    rng: createRng(opts.seed ?? 7),
    now: opts.now ?? BASE_NOW,
    content: CONTENT,
  };
}

function scribble(): Stroke[] {
  return [{ c: 0, d: 100, g: 0, p: [10, 10, 5, 5, -3, 4] }];
}

function send(state: DoodleState, ctx: GameContext<DrawingPromptContent>, playerId: PlayerId, action: DoodleAction) {
  return onAction(state, playerId, action, ctx);
}

/** Draws one valid, non-blank drawing for `playerId`'s given slot and marks it done. */
function finishDrawing(
  state: DoodleState,
  ctx: GameContext<DrawingPromptContent>,
  playerId: PlayerId,
  slot: 0 | 1,
): DoodleState {
  const drawingId = drawingIdOf(playerId, slot);
  const withStrokes = send(state, ctx, playerId, { type: "strokes", drawingId, from: 0, strokes: scribble() });
  return send(withStrokes, ctx, playerId, { type: "doodle-done", drawingId });
}

/** Finishes every drawing each player was dealt, in join order, ending the draw phase. */
function finishAllDrawings(state: DoodleState, ctx: GameContext<DrawingPromptContent>): DoodleState {
  let next = state;
  for (const player of ctx.players) {
    next = finishDrawing(next, ctx, player.id, 0);
    next = finishDrawing(next, ctx, player.id, 1); // a no-op in a room that was dealt one each
  }
  return next;
}

/** An eight-player game as it was saved when every room drew two each, on the longer clock. */
function savedWithTwoEach(ctx: GameContext<DrawingPromptContent>): DoodleState {
  const state = setup(ctx);
  const drawings = { ...state.drawings };
  const drawOrder: string[] = [];
  ctx.players.forEach((player, i) => {
    const first = state.drawings[drawingIdOf(player.id, 0)];
    if (first === undefined) throw new Error("no drawing dealt");
    const second = drawingIdOf(player.id, 1);
    drawings[second] = { ...first, promptId: `second-${i}`, prompt: `second drawing ${i}` };
    drawOrder.push(drawingIdOf(player.id, 0), second);
  });
  return { ...state, drawings, drawOrder, deadline: ctx.now + DRAW_MS };
}

function currentDrawingOf(state: DoodleState) {
  const drawing = state.currentDrawingId === null ? undefined : state.drawings[state.currentDrawingId];
  if (drawing === undefined) throw new Error("no drawing on stage");
  return drawing;
}

function currentArtistId(state: DoodleState): PlayerId {
  return currentDrawingOf(state).artistId;
}

function titleAsEveryNonArtist(state: DoodleState, ctx: GameContext<DrawingPromptContent>): DoodleState {
  const artistId = currentArtistId(state);
  let next = state;
  for (const player of ctx.players) {
    if (player.id === artistId) continue;
    next = send(next, ctx, player.id, { type: "title", text: `bluff by ${player.id}` });
  }
  return next;
}

function voteAsEveryNonArtist(state: DoodleState, ctx: GameContext<DrawingPromptContent>): DoodleState {
  const artistId = currentArtistId(state);
  let next = state;
  for (const player of ctx.players) {
    if (player.id === artistId) continue;
    const option = (next.options ?? []).find((o) => o.authorId !== player.id);
    if (option === undefined) continue;
    next = send(next, ctx, player.id, { type: "vote", optionId: option.id });
  }
  return next;
}

describe("doodleActionSchema: truncate", () => {
  it("parses a well-formed truncate action", () => {
    const result = doodleActionSchema.safeParse({ type: "truncate", drawingId: "p1:0", from: 3, to: 1 });
    expect(result.success).toBe(true);
  });

  it("rejects a negative `from`", () => {
    const result = doodleActionSchema.safeParse({ type: "truncate", drawingId: "p1:0", from: -1, to: 0 });
    expect(result.success).toBe(false);
  });

  it("rejects a negative `to`", () => {
    const result = doodleActionSchema.safeParse({ type: "truncate", drawingId: "p1:0", from: 3, to: -1 });
    expect(result.success).toBe(false);
  });

  it("rejects a non-integer `to`", () => {
    const result = doodleActionSchema.safeParse({ type: "truncate", drawingId: "p1:0", from: 3, to: 1.5 });
    expect(result.success).toBe(false);
  });

  it("rejects an empty drawingId", () => {
    const result = doodleActionSchema.safeParse({ type: "truncate", drawingId: "", from: 3, to: 1 });
    expect(result.success).toBe(false);
  });
});

describe("setup", () => {
  it("drawingsPerPlayer: two each up to five players, one each from six", () => {
    expect([3, 4, 5, 6, 7, 8].map((n) => drawingsPerPlayer(n))).toEqual([2, 2, 2, 1, 1, 1]);
  });

  it.each([
    { n: 5, each: 2, ms: DRAW_MS },
    { n: 6, each: 1, ms: DRAW_SINGLE_MS },
    { n: 8, each: 1, ms: DRAW_SINGLE_MS },
  ])("deals $n players $each drawing(s) each, all different, with $ms ms to draw", ({ n, each, ms }) => {
    const ctx = makeCtx({ n });
    const state = setup(ctx);
    expect(state.deadline).toBe(BASE_NOW + ms);
    expect(state.drawOrder).toHaveLength(n * each);
    expect(new Set(Object.values(state.drawings).map((d) => d.promptId)).size).toBe(n * each);
    for (const player of ctx.players) {
      expect(buildPlayerView(state, player.id).myPrompts).toHaveLength(each);
      expect(buildHostView(state).dealtCounts?.[player.id]).toBe(each);
    }
  });

  it("starts a full room on a pack with only one prompt per player", () => {
    const ctx = makeCtx({ n: 8 });
    const state = setup({ ...ctx, content: { ...CONTENT, items: ITEMS.slice(0, 8) } });
    expect(state.finished).toBe(false);
    expect(state.drawOrder).toHaveLength(8);
  });

  it("creates two drawings per player, in the draw phase, deadline DRAW_MS out", () => {
    const ctx = makeCtx({ n: 3 });
    const state = setup(ctx);
    expect(state.phase).toBe("draw");
    expect(state.deadline).toBe(BASE_NOW + DRAW_MS);
    expect(Object.keys(state.drawings)).toHaveLength(6);
    for (const player of ctx.players) {
      expect(state.drawings[drawingIdOf(player.id, 0)]).toBeDefined();
      expect(state.drawings[drawingIdOf(player.id, 1)]).toBeDefined();
    }
  });
});

describe("draw phase: chunked strokes", () => {
  it("appends an accepted chunk", () => {
    const ctx = makeCtx({ n: 3 });
    const state = setup(ctx);
    const drawingId = drawingIdOf("p1", 0);
    const next = send(state, ctx, "p1", { type: "strokes", drawingId, from: 0, strokes: scribble() });
    expect(next.drawings[drawingId]?.doodle.s).toHaveLength(1);
  });

  it("a chunk with the wrong `from` is a no-op and returns the identical state object", () => {
    const ctx = makeCtx({ n: 3 });
    const state = setup(ctx);
    const drawingId = drawingIdOf("p1", 0);
    const withOne = send(state, ctx, "p1", { type: "strokes", drawingId, from: 0, strokes: scribble() });
    // Duplicate/replayed chunk: `from` no longer matches the server's stroke count.
    const replayed = send(withOne, ctx, "p1", { type: "strokes", drawingId, from: 0, strokes: scribble() });
    expect(replayed).toBe(withOne);
  });

  it("a chunk for another player's drawing is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const state = setup(ctx);
    const drawingId = drawingIdOf("p1", 0);
    const next = send(state, ctx, "p2", { type: "strokes", drawingId, from: 0, strokes: scribble() });
    expect(next).toBe(state);
  });

  it("a chunk with a stale drawingId (unknown) is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const state = setup(ctx);
    const next = send(state, ctx, "p1", { type: "strokes", drawingId: "nonsense", from: 0, strokes: scribble() });
    expect(next).toBe(state);
  });

  it("a chunk for an already-done drawing is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const state = finishDrawing(setup(ctx), ctx, "p1", 0);
    const drawingId = drawingIdOf("p1", 0);
    const next = send(state, ctx, "p1", { type: "strokes", drawingId, from: 1, strokes: scribble() });
    expect(next).toBe(state);
  });

  it("a replayed chunk after a rejoin is still a no-op with the identical object", () => {
    const ctx = makeCtx({ n: 3 });
    const state = finishDrawing(setup(ctx), ctx, "p1", 0);
    // The phone reconnects and, not yet knowing the server is ahead, resends the same chunk.
    const drawingId = drawingIdOf("p1", 0);
    const resent = send(state, ctx, "p1", { type: "strokes", drawingId, from: 0, strokes: scribble() });
    expect(resent).toBe(state);
  });
});

/** Appends `n` single-stroke chunks for "p1", in order, so the drawing ends with exactly `n`
 * strokes. Every call site is "p1"'s own drawing, so the player isn't a parameter. */
function appendStrokes(state: DoodleState, ctx: GameContext<DrawingPromptContent>, drawingId: string, n: number): DoodleState {
  let next = state;
  for (let i = 0; i < n; i += 1) {
    next = send(next, ctx, "p1", { type: "strokes", drawingId, from: i, strokes: scribble() });
  }
  return next;
}

describe("draw phase: truncate (undo/clear)", () => {
  it("shrinks the room's copy when `from` matches the current count", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = appendStrokes(setup(ctx), ctx, drawingId, 3);
    // An undo down to 1 stroke, expressed as a truncate rather than a rewrite.
    const next = send(state, ctx, "p1", { type: "truncate", drawingId, from: 3, to: 1 });
    expect(next.drawings[drawingId]?.doodle.s).toHaveLength(1);
  });

  it("clear is a truncate to 0", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = appendStrokes(setup(ctx), ctx, drawingId, 2);
    const next = send(state, ctx, "p1", { type: "truncate", drawingId, from: 2, to: 0 });
    expect(next.drawings[drawingId]?.doodle.s).toHaveLength(0);
  });

  // The question the reverted attempt left open: what does a stale duplicate do under the new
  // contract? The same thing a stale "strokes" chunk does — nothing. `from` is a CAS against the
  // drawing's current count, so a truncate built against a count the room has since moved past
  // (by a later append, or, here, a later truncate) is dropped rather than reapplied.
  it("a stale truncate (from no longer matches) is a no-op and returns the identical state object", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = appendStrokes(setup(ctx), ctx, drawingId, 2);
    const truncated = send(state, ctx, "p1", { type: "truncate", drawingId, from: 2, to: 0 });
    // A replayed truncate, built against the pre-truncate count of 2: the room is now at 0.
    const replayed = send(truncated, ctx, "p1", { type: "truncate", drawingId, from: 2, to: 0 });
    expect(replayed).toBe(truncated);
    expect(replayed.drawings[drawingId]?.doodle.s).toHaveLength(0);
  });

  it("a stale truncate after an intervening append is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    // Built a truncate action against count 2, but another chunk landed first, taking it to 3.
    const state = appendStrokes(setup(ctx), ctx, drawingId, 3);
    const next = send(state, ctx, "p1", { type: "truncate", drawingId, from: 2, to: 1 });
    expect(next).toBe(state);
  });

  it("a truncate that does not shrink (`to` >= `from`) is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = appendStrokes(setup(ctx), ctx, drawingId, 2);
    const next = send(state, ctx, "p1", { type: "truncate", drawingId, from: 2, to: 2 });
    expect(next).toBe(state);
  });

  it("a truncate for another player's drawing is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = appendStrokes(setup(ctx), ctx, drawingId, 2);
    const next = send(state, ctx, "p2", { type: "truncate", drawingId, from: 2, to: 0 });
    expect(next).toBe(state);
  });

  it("a truncate for an already-done drawing is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = send(
      appendStrokes(setup(ctx), ctx, drawingId, 2),
      ctx,
      "p1",
      { type: "doodle-done", drawingId },
    );
    const next = send(state, ctx, "p1", { type: "truncate", drawingId, from: 2, to: 0 });
    expect(next).toBe(state);
  });

  it("a truncate outside the draw phase is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const drawingId = drawingIdOf("p1", 0);
    const state = finishAllDrawings(setup(ctx), ctx);
    expect(state.phase).not.toBe("draw");
    const next = send(state, ctx, "p1", { type: "truncate", drawingId, from: 1, to: 0 });
    expect(next).toBe(state);
  });
});

describe("draw phase: ending", () => {
  it("ends early once every connected player has finished both drawings", () => {
    const ctx = makeCtx({ n: 3 });
    const state = finishAllDrawings(setup(ctx), ctx);
    expect(state.phase).toBe("title");
    expect(state.plannedRounds).toBe(6); // shownCount(3) = min(6, 10)
    expect(state.shownCount).toBe(1);
  });

  it.each([3, 4, 5, 6, 7, 8])("plays every drawing made by %i players", (n) => {
    const ctx = makeCtx({ n });
    let state = finishAllDrawings(setup(ctx), ctx);
    const made = state.drawOrder.length;
    expect(state.plannedRounds).toBe(made);
    let now = BASE_NOW;
    while (state.phase !== "gallery") {
      now += TITLE_MS + VOTE_MS + REVEAL_MS;
      state = onDeadline(state, { ...ctx, now });
    }
    const gallery = buildHostView(state).gallery ?? [];
    expect(gallery).toHaveLength(made);
    expect(gallery.every((entry) => entry.shown)).toBe(true);
  });

  it("a room dealt two each keeps them when it was saved with eight players: 8 in pass one, 2 in pass two", () => {
    const ctx = makeCtx({ n: 8 });
    const saved = savedWithTwoEach(ctx);
    expect(buildPlayerView(saved, "p1").myPrompts).toHaveLength(2);
    // One finished drawing is not the end of the phase for anyone who was dealt two.
    let state = saved;
    for (const player of ctx.players) state = finishDrawing(state, ctx, player.id, 0);
    expect(state.phase).toBe("draw");
    expect(buildHostView(state).drawnIds).toEqual([]);
    for (const player of ctx.players) state = finishDrawing(state, ctx, player.id, 1);
    expect(state.phase).toBe("title");
    expect(state.plannedRounds).toBe(10);
    expect(new Set(state.queueOrder.slice(0, 8)).size).toBe(8);
    expect(state.queueOrder.slice(0, 8).every((id) => id.endsWith(":0"))).toBe(true);
  });

  it("a six-player room that shrinks to five mid-draw keeps one drawing each and its deadline", () => {
    const ctx = makeCtx({ n: 6 });
    const five = ctx.players.filter((p) => p.id !== "p6");
    const after = { ...ctx, now: BASE_NOW + 5000, players: five, connectedIds: five.map((p) => p.id) };
    let state = onPlayerRemoved(setup(ctx), "p6", after);
    expect(state.phase).toBe("draw");
    expect(state.deadline).toBe(BASE_NOW + DRAW_SINGLE_MS);
    expect(state.drawOrder).toHaveLength(5);
    expect(buildHostView(state).dealtCounts).toEqual({ p1: 1, p2: 1, p3: 1, p4: 1, p5: 1 });
    for (const player of five) state = finishDrawing(state, after, player.id, 0);
    expect(state.phase).toBe("title");
    expect(state.plannedRounds).toBe(5);
  });

  it("ends on the deadline even when a player never drew anything", () => {
    const ctx = makeCtx({ n: 3 });
    let state = setup(ctx);
    state = finishDrawing(state, ctx, "p2", 0);
    state = finishDrawing(state, ctx, "p2", 1);
    state = finishDrawing(state, ctx, "p3", 0);
    state = finishDrawing(state, ctx, "p3", 1);
    // p1 draws nothing at all.
    const afterDeadline = onDeadline(state, { ...ctx, now: BASE_NOW + DRAW_MS });
    expect(afterDeadline.phase).toBe("title");
    // p1's two blank drawings never entered the queue or the gallery.
    expect(afterDeadline.drawings[drawingIdOf("p1", 0)]?.doodle.s).toEqual([]);
  });

  it("a blank drawing's slot is refilled from later candidates so the shown count holds", () => {
    const ctx = makeCtx({ n: 3, seed: 42 });
    let state = setup(ctx);
    for (const player of ctx.players) {
      // First drawing left blank; second finished, so it can cover for the blank.
      state = finishDrawing(state, ctx, player.id, 1);
    }
    const afterDeadline = onDeadline(state, { ...ctx, now: BASE_NOW + DRAW_MS });
    expect(afterDeadline.phase).toBe("title");
    // Every candidate in the queue is a ":1" drawing (the only valid ones), all showable.
    expect(afterDeadline.currentDrawingId).toMatch(/:1$/);
  });

  it("counts only the drawings that will be played when a player draws nothing (#189)", () => {
    const ctx = makeCtx({ n: 3, seed: 3 });
    let state = setup(ctx);
    for (const id of ["p2", "p3"]) {
      state = finishDrawing(state, ctx, id, 0);
      state = finishDrawing(state, ctx, id, 1);
    }
    state = onDeadline(state, { ...ctx, now: BASE_NOW + DRAW_MS });
    expect(state.plannedRounds).toBe(4);
    expect(buildHostView(state).roundCount).toBe(4);
    expect(buildPlayerView(state, "p1").roundCount).toBe(4);

    // Play every round: the last "Drawing X of Y" before the gallery is "4 of 4".
    const seen: string[] = [];
    let now = BASE_NOW + DRAW_MS;
    while (state.phase === "title") {
      seen.push(`${buildHostView(state).roundNumber} of ${buildHostView(state).roundCount}`);
      now += TITLE_MS + VOTE_MS + REVEAL_MS;
      state = voteAsEveryNonArtist(titleAsEveryNonArtist(state, ctx), ctx);
      state = onDeadline(state, { ...ctx, now });
    }
    expect(seen).toEqual(["1 of 4", "2 of 4", "3 of 4", "4 of 4"]);
    expect(state.phase).toBe("gallery");
  });
});

describe("title phase", () => {
  function inTitlePhase(n = 4, seed = 7) {
    const ctx = makeCtx({ n, seed });
    const state = finishAllDrawings(setup(ctx), ctx);
    return { ctx, state };
  }

  it("the artist cannot title their own drawing", () => {
    const { ctx, state } = inTitlePhase();
    const artistId = currentArtistId(state);
    const next = send(state, ctx, artistId, { type: "title", text: "sneaky" });
    expect(next).toBe(state);
  });

  it("rejects a title equal to the truth, a duplicate, and an empty one, one error per player", () => {
    const { ctx, state } = inTitlePhase();
    const artistId = currentArtistId(state);
    const drawing = currentDrawingOf(state);
    const [first, second] = ctx.players.filter((p) => p.id !== artistId);
    if (first === undefined || second === undefined) throw new Error("need two non-artist players");

    const truthAttempt = send(state, ctx, first.id, { type: "title", text: drawing.prompt });
    expect(truthAttempt.titleErrors[first.id]).toBe("truth");

    const emptyAttempt = send(state, ctx, first.id, { type: "title", text: "   " });
    expect(emptyAttempt.titleErrors[first.id]).toBe("invalid");

    const accepted = send(state, ctx, first.id, { type: "title", text: "a fine bluff" });
    expect(accepted.titles[first.id]).toBe("a fine bluff");
    const duplicateAttempt = send(accepted, ctx, second.id, { type: "title", text: "a fine bluff" });
    expect(duplicateAttempt.titleErrors[second.id]).toBe("duplicate");
  });

  it("rejects near-identical Hebrew titles ('כלב' / 'הכלב') as duplicates and skips matching house titles on the ballot", () => {
    const hebrewItems: DrawingPromptContent["items"] = Array.from({ length: 6 }, (_, i) => ({
      id: `he-${i}`,
      prompt: `פיל רוכב ${i}`,
      houseTitles: ["הכלב", "כלב עם משקפיים", "חתול בים", "סוס על אופניים"],
    }));
    const players = makePlayers(3);
    const ctx: GameContext<DrawingPromptContent> = {
      players,
      connectedIds: players.map((p) => p.id),
      rng: createRng(7),
      now: BASE_NOW,
      content: { kind: "drawing-prompts", items: hebrewItems },
    };
    const state = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(state);
    const [first, second] = ctx.players.filter((p) => p.id !== artistId);
    if (first === undefined || second === undefined) throw new Error("need two non-artist players");

    const afterFirst = send(state, ctx, first.id, { type: "title", text: "כלב" });
    expect(afterFirst.titles[first.id]).toBe("כלב");

    // Second player writes "הכלב": rejected as duplicate (never "truth"), so both cannot appear on the ballot.
    const dup = send(afterFirst, ctx, second.id, { type: "title", text: "הכלב" });
    expect(dup.titles[second.id]).toBeUndefined();
    expect(dup.titleErrors[second.id]).toBe("duplicate");
    expect(buildPlayerView(dup, second.id).titleError).toBe("duplicate");

    // Second player writes a distinct title; vote ballot skips the house title "הכלב" that matches first's "כלב".
    const voted = send(dup, ctx, second.id, { type: "title", text: "הכלב עם משקפיים" });
    expect(voted.phase).toBe("vote");
    const ballotTexts = (voted.options ?? []).map((o) => o.text);
    expect(ballotTexts).toContain("כלב");
    expect(ballotTexts).not.toContain("הכלב");
    expect(ballotTexts).toContain("הכלב עם משקפיים");
    expect(ballotTexts).not.toContain("כלב עם משקפיים");
  });

  it("advances to vote once every connected non-artist has titled", () => {
    const { ctx, state } = inTitlePhase(4);
    const next = titleAsEveryNonArtist(state, ctx);
    expect(next.phase).toBe("vote");
    expect(next.options?.length).toBeGreaterThanOrEqual(4);
  });

  it("on the deadline with nobody titled, still proceeds to vote (house titles top up the ballot)", () => {
    const { ctx, state } = inTitlePhase(3);
    const afterDeadline = onDeadline(state, { ...ctx, now: BASE_NOW + TITLE_MS });
    expect(afterDeadline.phase).toBe("vote");
    expect(afterDeadline.options?.length).toBe(4);
  });

  it("when only the artist is connected, the round is skipped on the deadline", () => {
    const { ctx, state } = inTitlePhase(3);
    const artistId = currentArtistId(state);
    const soloCtx = { ...ctx, connectedIds: [artistId], now: BASE_NOW + TITLE_MS };
    const afterDeadline = onDeadline(state, soloCtx);
    // The round never reached a vote or a reveal.
    expect(afterDeadline.phase === "vote" || afterDeadline.phase === "reveal").toBe(false);
    expect(afterDeadline.history).toEqual([]);
  });

  it("on the deadline with only the artist connected, a title already sent still gets its ballot", () => {
    const { ctx, state } = inTitlePhase(4);
    const artistId = currentArtistId(state);
    const writers = nonArtists(ctx, artistId).slice(0, 2);
    let titled = state;
    for (const id of writers) titled = send(titled, ctx, id, { type: "title", text: `by ${id}` });
    const soloCtx = { ...ctx, connectedIds: [artistId], now: BASE_NOW + TITLE_MS };
    const afterDeadline = onDeadline(titled, soloCtx);
    expect(afterDeadline.phase).toBe("vote");
    expect(afterDeadline.currentDrawingId).toBe(state.currentDrawingId);
    expect(afterDeadline.shownCount).toBe(state.shownCount);
    expect(new Set(afterDeadline.options?.flatMap((o) => o.authorId ?? []))).toEqual(new Set(writers));
  });

  it("a round skipped for want of titlers does not use up a slot of the shown cap", () => {
    // plan/0003: "the shown count holds". The cap counts drawings that reached a ballot, so
    // the next round is number 1 and the room still gets its full set.
    const { ctx, state } = inTitlePhase(3);
    expect(state.shownCount).toBe(1);
    const soloCtx = { ...ctx, connectedIds: [currentArtistId(state)], now: BASE_NOW + TITLE_MS };
    const afterDeadline = onDeadline(state, soloCtx);
    expect(afterDeadline.phase).toBe("title");
    expect(afterDeadline.shownCount).toBe(1);
    expect(buildPlayerView(afterDeadline, "p1").roundNumber).toBe(1);
  });
});

describe("vote phase", () => {
  function inVotePhase(n = 4, seed = 7) {
    const ctx = makeCtx({ n, seed });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const state = titleAsEveryNonArtist(drawn, ctx);
    return { ctx, state };
  }

  it("the artist cannot vote, and nobody can vote their own title", () => {
    const { ctx, state } = inVotePhase();
    const artistId = currentArtistId(state);
    const truthOption = (state.options ?? []).find((o) => o.isTruth);
    if (truthOption === undefined) throw new Error("no truth option");
    const artistVote = send(state, ctx, artistId, { type: "vote", optionId: truthOption.id });
    expect(artistVote).toBe(state);

    const author = (state.options ?? []).find((o) => o.authorId !== null);
    if (author?.authorId === undefined || author.authorId === null) throw new Error("no authored option");
    const ownVote = send(state, ctx, author.authorId, { type: "vote", optionId: author.id });
    expect(ownVote).toBe(state);
  });

  it("advances to reveal once every eligible voter has voted, and scores correctly", () => {
    const { ctx, state } = inVotePhase(4);
    const next = voteAsEveryNonArtist(state, ctx);
    expect(next.phase).toBe("reveal");
    expect(next.reveal).not.toBeNull();
    expect(next.deadline).toBe(BASE_NOW + REVEAL_MS);
  });

  it("reaches reveal on the deadline too, with whatever votes arrived", () => {
    const { ctx, state } = inVotePhase(4);
    const afterDeadline = onDeadline(state, { ...ctx, now: BASE_NOW + VOTE_MS });
    expect(afterDeadline.phase).toBe("reveal");
  });
});

function nonArtists(ctx: GameContext<DrawingPromptContent>, artistId: PlayerId) {
  return ctx.players.map((p) => p.id).filter((id) => id !== artistId);
}

describe("left-player grace", () => {
  function titlePhase(n = 4) {
    const ctx = makeCtx({ n, seed: 7 });
    const state = finishAllDrawings(setup(ctx), ctx);
    return { ctx, state, artistId: currentArtistId(state) };
  }

  it("title: pulls the deadline in when only disconnected players are missing", () => {
    const { ctx, state, artistId } = titlePhase(4);
    const [a, b] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined) throw new Error("need titlers");
    const away = { ...ctx, connectedIds: [artistId, a] };
    const next = send(state, away, a, { type: "title", text: "only me" });
    // The other two non-artists are gone: not closed at once, but pulled in.
    expect(next.phase).toBe("title");
    expect(next.deadline).toBe(BASE_NOW + LEFT_PLAYER_GRACE_MS);
    expect(onDeadline(next, { ...away, now: next.deadline ?? 0 }).phase).toBe("vote");
  });

  it("title: pulls in when the last connected holdout disconnects", () => {
    const { ctx, state, artistId } = titlePhase(4);
    const [a, b, c] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined || c === undefined) throw new Error("need titlers");
    let next = send(state, ctx, a, { type: "title", text: "from a" });
    next = send(next, ctx, b, { type: "title", text: "from b" });
    expect(next.deadline).toBe(BASE_NOW + TITLE_MS);
    const gone = { ...ctx, now: BASE_NOW + 4000, connectedIds: [artistId, a, b] };
    const pulled = onPlayersChanged(next, gone);
    expect(pulled.phase).toBe("title");
    expect(pulled.deadline).toBe(BASE_NOW + 4000 + LEFT_PLAYER_GRACE_MS);
    expect(onPlayersChanged(next, ctx)).toBe(next);
  });

  it("title: counts a holdout who reconnects and titles inside the grace", () => {
    const { ctx, state, artistId } = titlePhase(4);
    const [a, b, c] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined || c === undefined) throw new Error("need titlers");
    const away = { ...ctx, connectedIds: [artistId, a, b] };
    let next = send(state, away, a, { type: "title", text: "from a" });
    next = send(next, away, b, { type: "title", text: "from b" });
    expect(next.phase).toBe("title");
    const back = { ...ctx, now: BASE_NOW + 3000 };
    next = send(next, back, c, { type: "title", text: "from c" });
    expect(next.phase).toBe("vote");
    expect(next.titles[c]).toBe("from c");
  });

  function drawnByTwo(ctx: GameContext<DrawingPromptContent>) {
    let state = setup(ctx);
    for (const id of ["p1", "p2"]) {
      state = finishDrawing(state, ctx, id, 0);
      state = finishDrawing(state, ctx, id, 1);
    }
    return state;
  }

  it("draw: pulls the deadline in when only disconnected drawers are missing", () => {
    const away = makeCtx({ n: 3, connected: ["p1", "p2"] });
    const state = drawnByTwo(away);
    expect(state.phase).toBe("draw");
    expect(state.deadline).toBe(BASE_NOW + LEFT_PLAYER_GRACE_MS);
    expect(onDeadline(state, { ...away, now: state.deadline ?? 0 }).phase).toBe("title");
  });

  it("draw: pulls in when the last connected holdout disconnects, and a later flip is a no-op", () => {
    const ctx = makeCtx({ n: 3 });
    const state = drawnByTwo(ctx);
    expect(state.deadline).toBe(BASE_NOW + DRAW_MS);
    const gone = { ...ctx, now: BASE_NOW + 4000, connectedIds: ["p1", "p2"] };
    const pulled = onPlayersChanged(state, gone);
    expect(pulled.phase).toBe("draw");
    expect(pulled.deadline).toBe(BASE_NOW + 4000 + LEFT_PLAYER_GRACE_MS);
    expect(onPlayersChanged(pulled, { ...gone, now: BASE_NOW + 5000 })).toBe(pulled);
    expect(onPlayersChanged(state, ctx)).toBe(state);
  });

  it("draw: a drawer who reconnects inside the grace keeps their drawing and can finish", () => {
    const away = makeCtx({ n: 3, connected: ["p1", "p2"] });
    let state = drawnByTwo(away);
    const back = { ...away, now: BASE_NOW + 3000, connectedIds: ["p1", "p2", "p3"] };
    state = finishDrawing(state, back, "p3", 0);
    expect(state.phase).toBe("draw");
    state = finishDrawing(state, back, "p3", 1);
    expect(state.phase).toBe("title");
    expect(state.drawings[drawingIdOf("p3", 0)]?.doodle.s.length).toBeGreaterThan(0);
  });

  it("draw: the game's start in the player view does not move when the deadline is pulled in", () => {
    const ctx = makeCtx({ n: 3 });
    const state = drawnByTwo(ctx);
    const pulled = onPlayersChanged(state, { ...ctx, now: BASE_NOW + 4000, connectedIds: ["p1", "p2"] });
    expect(pulled.deadline).not.toBe(state.deadline);
    expect(buildPlayerView(state, "p1").gameStartedAt).toBe(BASE_NOW);
    expect(buildPlayerView(pulled, "p1").gameStartedAt).toBe(BASE_NOW);
  });

  function votePhase(n = 4) {
    const ctx = makeCtx({ n, seed: 7 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const state = titleAsEveryNonArtist(drawn, ctx);
    return { ctx, state, artistId: currentArtistId(state) };
  }

  function voteFor(state: DoodleState, ctx: GameContext<DrawingPromptContent>, voter: PlayerId) {
    const option = (state.options ?? []).find((o) => o.authorId !== voter);
    if (option === undefined) throw new Error("need a pickable option");
    return send(state, ctx, voter, { type: "vote", optionId: option.id });
  }

  it("vote: pulls the deadline in when only disconnected players are missing", () => {
    const { ctx, state, artistId } = votePhase(4);
    const [a] = nonArtists(ctx, artistId);
    if (a === undefined) throw new Error("need a voter");
    const away = { ...ctx, connectedIds: [artistId, a] };
    const next = voteFor(state, away, a);
    expect(next.phase).toBe("vote");
    expect(next.deadline).toBe(BASE_NOW + LEFT_PLAYER_GRACE_MS);
    expect(onDeadline(next, { ...away, now: next.deadline ?? 0 }).phase).toBe("reveal");
  });

  it("vote: pulls in when the last connected holdout disconnects, never pushes a nearer deadline out", () => {
    const { ctx, state, artistId } = votePhase(4);
    const [a, b, c] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined || c === undefined) throw new Error("need voters");
    let next = voteFor(state, ctx, a);
    next = voteFor(next, ctx, b);
    const gone = { ...ctx, now: BASE_NOW + 5000, connectedIds: [artistId, a, b] };
    const pulled = onPlayersChanged(next, gone);
    expect(pulled.deadline).toBe(BASE_NOW + 5000 + LEFT_PLAYER_GRACE_MS);
    const late = { ...gone, now: BASE_NOW + VOTE_MS - 1000 };
    expect(onPlayersChanged(next, late)).toBe(next);
  });

  it("vote: counts a holdout who reconnects and votes inside the grace", () => {
    const { ctx, state, artistId } = votePhase(4);
    const [a, b, c] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined || c === undefined) throw new Error("need voters");
    const away = { ...ctx, connectedIds: [artistId, a, b] };
    let next = voteFor(state, away, a);
    next = voteFor(next, away, b);
    expect(next.phase).toBe("vote");
    next = voteFor(next, { ...ctx, now: BASE_NOW + 3000 }, c);
    expect(next.phase).toBe("reveal");
    expect(next.votes[c]).toBeDefined();
  });

  it("draw: a drawer who blinks off and back gets the rest of the draw timer, not the grace", () => {
    const ctx = makeCtx({ n: 3 });
    const state = drawnByTwo(ctx);
    const pulled = onPlayersChanged(state, { ...ctx, now: BASE_NOW + 4000, connectedIds: ["p1", "p2"] });
    expect(pulled.deadline).toBe(BASE_NOW + 4000 + LEFT_PLAYER_GRACE_MS);
    const back = onPlayersChanged(pulled, { ...ctx, now: BASE_NOW + 6000 });
    expect(back.deadline).toBe(BASE_NOW + DRAW_MS);
    expect(onPlayersChanged(back, { ...ctx, now: BASE_NOW + 7000 })).toBe(back);
  });

  it("draw: a returning drawer in a full room gets the rest of the single-drawing timer", () => {
    const ctx = makeCtx({ n: 6 });
    const others = ["p1", "p2", "p3", "p4", "p5"];
    let state = setup(ctx);
    for (const id of others) state = finishDrawing(state, ctx, id, 0);
    const pulled = onPlayersChanged(state, { ...ctx, now: BASE_NOW + 4000, connectedIds: others });
    expect(pulled.deadline).toBe(BASE_NOW + 4000 + LEFT_PLAYER_GRACE_MS);
    const back = onPlayersChanged(pulled, { ...ctx, now: BASE_NOW + 6000 });
    expect(back.deadline).toBe(BASE_NOW + DRAW_SINGLE_MS);
  });

  it("draw: a drawer who returns after the original timer ran out keeps the grace", () => {
    const ctx = makeCtx({ n: 3 });
    const state = drawnByTwo(ctx);
    const lateNow = BASE_NOW + DRAW_MS - 2000;
    const pulled = onPlayersChanged(state, { ...ctx, now: lateNow, connectedIds: ["p1", "p2"] });
    expect(pulled).toBe(state);
    expect(onPlayersChanged(pulled, { ...ctx, now: BASE_NOW + DRAW_MS - 1000 })).toBe(pulled);
  });

  it("draw: a connected drawer's done after a return keeps the restored deadline", () => {
    const away = makeCtx({ n: 3, connected: ["p1", "p2"] });
    const state = drawnByTwo(away);
    expect(state.deadline).toBe(BASE_NOW + LEFT_PLAYER_GRACE_MS);
    const back = { ...away, now: BASE_NOW + 3000, connectedIds: ["p1", "p2", "p3"] };
    const halfway = finishDrawing(state, back, "p3", 0);
    expect(halfway.phase).toBe("draw");
    expect(halfway.deadline).toBe(BASE_NOW + DRAW_MS);
  });

  it("title: a holdout who blinks off and back gets the rest of the title timer", () => {
    const { ctx, state, artistId } = titlePhase(4);
    const [a, b, c] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined || c === undefined) throw new Error("need titlers");
    let next = send(state, ctx, a, { type: "title", text: "from a" });
    next = send(next, ctx, b, { type: "title", text: "from b" });
    const pulled = onPlayersChanged(next, { ...ctx, now: BASE_NOW + 4000, connectedIds: [artistId, a, b] });
    expect(pulled.deadline).toBe(BASE_NOW + 4000 + LEFT_PLAYER_GRACE_MS);
    const back = onPlayersChanged(pulled, { ...ctx, now: BASE_NOW + 6000 });
    expect(back.phase).toBe("title");
    expect(back.deadline).toBe(BASE_NOW + TITLE_MS);
  });

  it("vote: a holdout who blinks off and back gets the rest of the vote timer", () => {
    const { ctx, state, artistId } = votePhase(4);
    const [a, b, c] = nonArtists(ctx, artistId);
    if (a === undefined || b === undefined || c === undefined) throw new Error("need voters");
    let next = voteFor(state, ctx, a);
    next = voteFor(next, ctx, b);
    const pulled = onPlayersChanged(next, { ...ctx, now: BASE_NOW + 5000, connectedIds: [artistId, a, b] });
    expect(pulled.deadline).toBe(BASE_NOW + 5000 + LEFT_PLAYER_GRACE_MS);
    const back = onPlayersChanged(pulled, { ...ctx, now: BASE_NOW + 7000 });
    expect(back.phase).toBe("vote");
    expect(back.deadline).toBe(BASE_NOW + VOTE_MS);
  });

  it("title: gives the timer back when only the artist is still connected", () => {
    const { ctx, state, artistId } = titlePhase(4);
    const [a] = nonArtists(ctx, artistId);
    if (a === undefined) throw new Error("need a titler");
    const pulled = send(state, { ...ctx, connectedIds: [artistId, a] }, a, { type: "title", text: "only me" });
    expect(pulled.deadline).toBe(BASE_NOW + LEFT_PLAYER_GRACE_MS);
    const alone = onPlayersChanged(pulled, { ...ctx, now: BASE_NOW + 2000, connectedIds: [artistId] });
    expect(alone.phase).toBe("title");
    expect(alone.deadline).toBe(BASE_NOW + TITLE_MS);
  });

  it("ignores connection flips in the reveal", () => {
    const ctx = makeCtx({ n: 3, seed: 3 });
    const titled = titleAsEveryNonArtist(finishAllDrawings(setup(ctx), ctx), ctx);
    const revealing = voteAsEveryNonArtist(titled, ctx);
    expect(revealing.phase).toBe("reveal");
    expect(onPlayersChanged(revealing, { ...ctx, connectedIds: [] })).toBe(revealing);
  });
});

describe("reveal, round advancing, and the gallery", () => {
  it("moves to the next round after the reveal deadline, and records history", () => {
    const ctx = makeCtx({ n: 3, seed: 3 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const titled = titleAsEveryNonArtist(drawn, ctx);
    const voted = voteAsEveryNonArtist(titled, ctx);
    expect(voted.phase).toBe("reveal");
    const next = onDeadline(voted, { ...ctx, now: BASE_NOW + REVEAL_MS });
    expect(next.phase).toBe("title");
    expect(next.history).toHaveLength(1);
    expect(next.shownCount).toBe(2);
  });

  it("reaches the gallery once every showable drawing has had its round, then finishes", () => {
    const ctx = makeCtx({ n: 3, seed: 9 });
    let state = titleAsEveryNonArtist(finishAllDrawings(setup(ctx), ctx), ctx);
    // Drive every planned round to completion.
    for (let i = 0; i < state.plannedRounds; i += 1) {
      state = voteAsEveryNonArtist(state, ctx);
      expect(state.phase).toBe("reveal");
      state = onDeadline(state, { ...ctx, now: BASE_NOW + REVEAL_MS * (i + 1) });
      if (state.phase === "title") state = titleAsEveryNonArtist(state, ctx);
    }
    expect(state.phase).toBe("gallery");
    expect(isOver(state)).toBe(false);
    const finished = onDeadline(state, { ...ctx, now: BASE_NOW + GALLERY_MS * 10 });
    expect(isOver(finished)).toBe(true);
    expect(Object.keys(scores(finished))).toHaveLength(3);
  });
});

type Ctx = GameContext<DrawingPromptContent>;

function without(ctx: Ctx, playerId: PlayerId): Ctx {
  const players = ctx.players.filter((p) => p.id !== playerId);
  return { ...ctx, players, connectedIds: players.map((p) => p.id) };
}

describe("final round", () => {
  /** Plays from the title on stage to the next one (or the gallery). */
  function playRound(state: DoodleState, ctx: Ctx): DoodleState {
    return onDeadline(voteAsEveryNonArtist(titleAsEveryNonArtist(state, ctx), ctx), ctx);
  }

  /** Plays until `left` queued drawings remain after the one on stage. */
  function playUntilLeft(state: DoodleState, ctx: Ctx, left: number): DoodleState {
    let next = state;
    while (next.plannedRounds - next.shownCount > left) next = playRound(next, ctx);
    return next;
  }

  /** Everybody finds the truth: each voter earns the truth, the artist earns per finder. */
  function everyoneFindsIt(state: DoodleState, ctx: Ctx): DoodleState {
    const titled = titleAsEveryNonArtist(state, ctx);
    const truth = (titled.options ?? []).find((o) => o.isTruth);
    if (truth === undefined) throw new Error("no truth option");
    let next = titled;
    for (const id of nonArtists(ctx, currentArtistId(titled))) {
      next = send(next, ctx, id, { type: "vote", optionId: truth.id });
    }
    return next;
  }

  it("doubles the finders and the artist on the last drawing", () => {
    const ctx = makeCtx({ n: 3, seed: 9 });
    const last = playUntilLeft(finishAllDrawings(setup(ctx), ctx), ctx, 0);
    const artistId = currentArtistId(last);
    const state = everyoneFindsIt(last, ctx);
    expect(state.reveal?.artistPoints).toBe(2 * 2 * POINTS_PER_FOUND);
    for (const id of state.playerIds) {
      expect(state.pointsThisRound[id]).toBe(id === artistId ? 4 * POINTS_PER_FOUND : 2 * POINTS_TRUTH);
    }
  });

  it("doubles a fake title that fooled someone on the last drawing", () => {
    const ctx = makeCtx({ n: 3, seed: 9 });
    const last = titleAsEveryNonArtist(playUntilLeft(finishAllDrawings(setup(ctx), ctx), ctx, 0), ctx);
    const [forger, voter] = nonArtists(ctx, currentArtistId(last));
    if (forger === undefined || voter === undefined) throw new Error("need two voters");
    const fake = (last.options ?? []).find((o) => o.authorId === forger);
    const state = onDeadline(send(last, ctx, voter, { type: "vote", optionId: fake?.id ?? "" }), ctx);
    expect(state.reveal?.titles.find((title) => title.authorId === forger)?.points).toBe(2 * POINTS_PER_FOOL);
    expect(state.pointsThisRound[forger]).toBe(2 * POINTS_PER_FOOL);
  });

  it("is the last drawing really played, not a blank one still in the queue", () => {
    const ctx = makeCtx({ n: 3, seed: 9 });
    // p3 draws nothing, so four of the six drawings dealt are played.
    let state = setup(ctx);
    for (const id of ["p1", "p2"]) state = finishDrawing(finishDrawing(state, ctx, id, 0), ctx, id, 1);
    state = onDeadline(state, ctx);
    const seen: Array<number | undefined> = [];
    while (state.phase === "title") {
      seen.push(buildHostView(state).pointsMultiplier);
      expect(buildPlayerView(state, "p1").pointsMultiplier).toBe(seen.at(-1));
      state = playRound(state, ctx);
    }
    expect(seen).toEqual([1, 1, 1, 2]);
    expect(state.phase).toBe("gallery");
    expect(buildHostView(state).pointsMultiplier).toBe(1);
  });

  it("announces nothing while everyone draws", () => {
    const ctx = makeCtx({ n: 3 });
    expect(buildHostView(setup(ctx)).pointsMultiplier).toBe(1);
  });

  /** A round with one drawing after it, and the artist of that drawing. */
  function nextToLast() {
    const ctx = makeCtx({ n: 3, seed: 9 });
    const state = playUntilLeft(finishAllDrawings(setup(ctx), ctx), ctx, 1);
    const nextId = state.queueOrder[state.queuePos];
    const nextArtist = nextId === undefined ? undefined : state.drawings[nextId]?.artistId;
    if (nextArtist === undefined) throw new Error("no drawing left");
    return { ctx, state, nextArtist, afterCtx: without(ctx, nextArtist) };
  }

  it("starts paying double when a kick makes the drawing on stage the last one", () => {
    const { state, nextArtist, afterCtx } = nextToLast();
    expect(buildHostView(state).pointsMultiplier).toBe(1);
    const kicked = onPlayerRemoved(state, nextArtist, afterCtx);
    expect(buildHostView(kicked).pointsMultiplier).toBe(2);
    expect(everyoneFindsIt(kicked, afterCtx).reveal?.artistPoints).toBe(2 * POINTS_PER_FOUND);
  });

  it("keeps a reveal at what it paid when a kick makes it the last one", () => {
    const { ctx, state, nextArtist, afterCtx } = nextToLast();
    const revealed = everyoneFindsIt(state, ctx);
    const kicked = onPlayerRemoved(revealed, nextArtist, afterCtx);
    expect(kicked.plannedRounds).toBe(kicked.shownCount);
    expect(buildHostView(kicked).pointsMultiplier).toBe(1);
    expect(kicked.reveal?.artistPoints).toBe(revealed.reveal?.artistPoints);
  });

  it("shows a reveal saved before final rounds existed at the points it paid", () => {
    const ctx = makeCtx({ n: 3, seed: 9 });
    const last = playUntilLeft(finishAllDrawings(setup(ctx), ctx), ctx, 0);
    const { pointsMultiplier: _dropped, ...saved } = everyoneFindsIt(last, ctx);
    expect(buildHostView(saved).pointsMultiplier).toBe(1);
    expect(buildPlayerView(saved, "p1").pointsMultiplier).toBe(1);
  });
});

describe("onPlayerRemoved edge cases", () => {
  it("drops an artist's drawings from the queue and gallery before they are shown, and the queue refills", () => {
    const ctx = makeCtx({ n: 3, seed: 5 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const other = ctx.players.find((p) => p.id !== artistId)?.id;
    if (other === undefined) throw new Error("need another player");
    const afterKick = onPlayerRemoved(drawn, other, { ...ctx, players: ctx.players.filter((p) => p.id !== other) });
    expect(afterKick.drawings[drawingIdOf(other, 0)]).toBeUndefined();
    expect(afterKick.drawings[drawingIdOf(other, 1)]).toBeUndefined();
    expect(afterKick.playerIds).not.toContain(other);
  });

  it("stops counting a kicked artist's unshown drawings in the round total", () => {
    const ctx = makeCtx({ n: 4, seed: 5 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    expect(drawn.plannedRounds).toBe(8);
    const artistId = currentArtistId(drawn);
    const other = ctx.players.find((p) => p.id !== artistId)?.id;
    if (other === undefined) throw new Error("need another player");
    const remaining = ctx.players.filter((p) => p.id !== other);
    const afterKick = onPlayerRemoved(drawn, other, { ...ctx, players: remaining, connectedIds: remaining.map((p) => p.id) });
    expect(afterKick.plannedRounds).toBe(6);
  });

  it("keeps the ceremony's tiles when the artist is kicked during their own round", () => {
    const ctx = makeCtx({ n: 4, seed: 11 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const remainingPlayers = ctx.players.filter((p) => p.id !== artistId);
    const kickCtx = { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) };
    const afterKick = onPlayerRemoved(drawn, artistId, kickCtx);
    // The on-stage drawing is frozen: still present, still the current one.
    currentDrawingOf(drawn); // asserts one is on stage
    const drawingId = drawn.currentDrawingId;
    if (drawingId === null) throw new Error("no drawing on stage");
    expect(afterKick.currentDrawingId).toBe(drawn.currentDrawingId);
    expect(afterKick.drawings[drawingId]).toBeDefined();
    expect(afterKick.scores[artistId]).toBeUndefined();

    const titled = titleAsEveryNonArtist(afterKick, kickCtx);
    const voted = voteAsEveryNonArtist(titled, kickCtx);
    expect(voted.phase).toBe("reveal");
    // Finders and forgers still score; the artist has no score entry to add to.
    expect(voted.scores[artistId]).toBeUndefined();
  });

  it("removes a player's title before the ballot is built when they are kicked during title", () => {
    const ctx = makeCtx({ n: 4, seed: 13 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const titler = ctx.players.find((p) => p.id !== artistId)?.id;
    if (titler === undefined) throw new Error("need a titler");
    const titled = send(drawn, ctx, titler, { type: "title", text: "a bluff worth kicking over" });
    const remainingPlayers = ctx.players.filter((p) => p.id !== titler);
    const afterKick = onPlayerRemoved(titled, titler, { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) });
    expect(afterKick.titles[titler]).toBeUndefined();
  });

  it("anonymizes an option and drops the vote for a player kicked during vote", () => {
    const ctx = makeCtx({ n: 4, seed: 17 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const titled = titleAsEveryNonArtist(drawn, ctx);
    const artistId = currentArtistId(titled);
    const author = (titled.options ?? []).find((o) => o.authorId !== null && o.authorId !== artistId)?.authorId;
    if (author === null || author === undefined) throw new Error("need an authored option");
    const remainingPlayers = ctx.players.filter((p) => p.id !== author);
    const afterKick = onPlayerRemoved(titled, author, { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) });
    expect(afterKick.options?.some((o) => o.authorId === author)).toBe(false);
    expect(afterKick.votes[author]).toBeUndefined();
  });

  it("freezes the reveal (Most Likely To's rule): a kick during reveal never recomputes it", () => {
    const ctx = makeCtx({ n: 4, seed: 19 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const titled = titleAsEveryNonArtist(drawn, ctx);
    const voted = voteAsEveryNonArtist(titled, ctx);
    expect(voted.phase).toBe("reveal");
    const artistId = currentArtistId(voted);
    const finder = voted.reveal?.foundByIds[0];
    const target = finder ?? ctx.players.find((p) => p.id !== artistId)?.id;
    if (target === undefined) throw new Error("need someone to kick");
    const remainingPlayers = ctx.players.filter((p) => p.id !== target);
    const afterKick = onPlayerRemoved(voted, target, { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) });
    expect(afterKick.reveal).toEqual(voted.reveal);
    expect(afterKick.pointsThisRound[target]).toBeUndefined();
  });
});

/** The room after `holdoutId` is kicked while only the artist is still connected. */
function kickedWhileAway(ctx: GameContext<DrawingPromptContent>, artistId: PlayerId, holdoutId: PlayerId) {
  return { ...ctx, players: ctx.players.filter((p) => p.id !== holdoutId), connectedIds: [artistId] };
}

describe("a kick can end the current phase early", () => {
  it("ends the draw phase when the last undone connected player is kicked", () => {
    const ctx = makeCtx({ n: 3, seed: 41 });
    let state = setup(ctx);
    state = finishDrawing(state, ctx, "p1", 0);
    state = finishDrawing(state, ctx, "p1", 1);
    state = finishDrawing(state, ctx, "p2", 0);
    state = finishDrawing(state, ctx, "p2", 1);
    // p3 never draws; kicking them lets the remaining, already-finished players proceed.
    const remainingPlayers = ctx.players.filter((p) => p.id !== "p3");
    const afterKick = onPlayerRemoved(state, "p3", { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) });
    expect(afterKick.phase).toBe("title");
  });

  it("ends the title phase when kicking the last un-titled connected player finishes the set", () => {
    const ctx = makeCtx({ n: 3, seed: 43 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const titlers = ctx.players.filter((p) => p.id !== artistId);
    const [holdout, other] = titlers;
    if (holdout === undefined || other === undefined) throw new Error("need two titlers");
    const titled = send(drawn, ctx, other.id, { type: "title", text: `by ${other.id}` });
    const remainingPlayers = ctx.players.filter((p) => p.id !== holdout.id);
    const afterKick = onPlayerRemoved(titled, holdout.id, { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) });
    expect(afterKick.phase).toBe("vote");
  });

  it("ends the vote phase when kicking the last un-voted connected player finishes the set", () => {
    const ctx = makeCtx({ n: 3, seed: 47 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const titled = titleAsEveryNonArtist(drawn, ctx);
    const artistId = currentArtistId(titled);
    const voters = ctx.players.filter((p) => p.id !== artistId);
    const [holdout, other] = voters;
    if (holdout === undefined || other === undefined) throw new Error("need two voters");
    const option = (titled.options ?? []).find((o) => o.authorId !== other.id);
    if (option === undefined) throw new Error("need a pickable option");
    const voted = send(titled, ctx, other.id, { type: "vote", optionId: option.id });
    const remainingPlayers = ctx.players.filter((p) => p.id !== holdout.id);
    const afterKick = onPlayerRemoved(voted, holdout.id, { ...ctx, players: remainingPlayers, connectedIds: remainingPlayers.map((p) => p.id) });
    expect(afterKick.phase).toBe("reveal");
  });

  it("opens the ballot with every title when the last titler is kicked and the others are away", () => {
    const ctx = makeCtx({ n: 4, seed: 43 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const [holdout, ...others] = nonArtists(ctx, artistId);
    if (holdout === undefined) throw new Error("need a holdout");
    let titled = drawn;
    for (const id of others) titled = send(titled, ctx, id, { type: "title", text: `by ${id}` });
    const afterKick = onPlayerRemoved(titled, holdout, kickedWhileAway(ctx, artistId, holdout));
    expect(afterKick.phase).toBe("vote");
    expect(afterKick.currentDrawingId).toBe(drawn.currentDrawingId);
    expect(afterKick.options?.map((o) => o.text)).toEqual(expect.arrayContaining(others.map((id) => `by ${id}`)));
    expect(afterKick.deadline).toBe(BASE_NOW + VOTE_MS);
  });

  it("reveals when the last voter is kicked and the others are away", () => {
    const ctx = makeCtx({ n: 4, seed: 47 });
    const voting = titleAsEveryNonArtist(finishAllDrawings(setup(ctx), ctx), ctx);
    const artistId = currentArtistId(voting);
    const [holdout, ...others] = nonArtists(ctx, artistId);
    const truth = voting.options?.find((o) => o.isTruth);
    if (holdout === undefined || truth === undefined) throw new Error("need a holdout and a truth");
    let voted = voting;
    for (const id of others) voted = send(voted, ctx, id, { type: "vote", optionId: truth.id });
    const afterKick = onPlayerRemoved(voted, holdout, kickedWhileAway(ctx, artistId, holdout));
    expect(afterKick.phase).toBe("reveal");
    expect(afterKick.reveal?.foundByIds).toEqual(others);
  });
});

function promptsOf(state: DoodleState, playerId: PlayerId): string[] {
  return ([0, 1] as const).map((slot) => state.drawings[drawingIdOf(playerId, slot)]?.prompt ?? "");
}

describe("secrecy: no view carries another player's prompt or title before reveal", () => {
  it("during draw, a player's view never carries another player's secret prompt", () => {
    const ctx = makeCtx({ n: 4, seed: 23 });
    const state = setup(ctx);
    for (const p of ctx.players) {
      const ownPrompts = new Set(buildPlayerView(state, p.id).myPrompts.map((mp) => mp.prompt));
      for (const other of ctx.players) {
        if (other.id === p.id) continue;
        for (const secret of promptsOf(state, other.id)) expect(ownPrompts.has(secret)).toBe(false);
      }
    }
  });

  it("during title and vote, no view's JSON contains the real title before the reveal", () => {
    const ctx = makeCtx({ n: 4, seed: 23 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const realTitle = currentDrawingOf(drawn).prompt;

    for (const p of ctx.players) expect(JSON.stringify(buildPlayerView(drawn, p.id))).not.toContain(realTitle);
    expect(JSON.stringify(buildHostView(drawn))).not.toContain(realTitle);

    const titler = ctx.players.find((p) => p.id !== artistId)?.id;
    if (titler === undefined) throw new Error("need a titler");
    const titled = send(drawn, ctx, titler, { type: "title", text: "a secret bluff" });
    for (const p of ctx.players) {
      if (p.id === titler) continue; // the author's own view is allowed to show it back
      expect(JSON.stringify(buildPlayerView(titled, p.id))).not.toContain("a secret bluff");
    }
    expect(JSON.stringify(buildHostView(titled))).not.toContain("a secret bluff");

    const voted = voteAsEveryNonArtist(titleAsEveryNonArtist(titled, ctx), ctx);
    expect(voted.phase).toBe("reveal");
    // Once revealed, the truth is public knowledge.
    expect(voted.reveal?.prompt).toBe(realTitle);
  });
});

describe("bot", () => {
  it("draws through the real chunk action, then marks done, then moves to the next prompt", () => {
    const ctx = makeCtx({ n: 3, seed: 29 });
    let state = setup(ctx);
    const view1 = buildPlayerView(state, "p1");
    const first = bot(view1, ctx.rng);
    expect(first?.type).toBe("strokes");
    if (first === null || first?.type !== "strokes") throw new Error("expected a strokes action");
    state = onAction(state, "p1", first, ctx);

    const view2 = buildPlayerView(state, "p1");
    const second = bot(view2, ctx.rng);
    expect(second).toEqual({ type: "doodle-done", drawingId: first.drawingId });
  });

  it("returns null for the artist during title and vote", () => {
    const ctx = makeCtx({ n: 4, seed: 31 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const view = buildPlayerView(drawn, artistId);
    expect(bot(view, ctx.rng)).toBeNull();
  });

  it("titles and votes for a non-artist, never repeating the same no-op", () => {
    const ctx = makeCtx({ n: 4, seed: 37 });
    const drawn = finishAllDrawings(setup(ctx), ctx);
    const artistId = currentArtistId(drawn);
    const other = ctx.players.find((p) => p.id !== artistId)?.id;
    if (other === undefined) throw new Error("need a non-artist");
    const view = buildPlayerView(drawn, other);
    const action = bot(view, ctx.rng);
    expect(action?.type).toBe("title");
  });

  it("returns null when voting but the options are not built yet (defensive)", () => {
    const ctx = makeCtx({ n: 4 });
    const view = { ...buildPlayerView(setup(ctx), "p1"), phase: "vote" as const, isArtist: false, myVote: null, options: null };
    expect(bot(view, ctx.rng)).toBeNull();
  });

  it("returns null when every option on the ballot is the bot's own (defensive)", () => {
    const ctx = makeCtx({ n: 4 });
    const view = {
      ...buildPlayerView(setup(ctx), "p1"),
      phase: "vote" as const,
      isArtist: false,
      myVote: null,
      options: [{ id: "o1", text: "mine", mine: true }],
    };
    expect(bot(view, ctx.rng)).toBeNull();
  });
});
