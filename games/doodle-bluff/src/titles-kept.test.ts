// Titles sent before the writers' phones dropped, played through the real room: they reach a
// ballot, the phases after it end by themselves, and whoever comes back in time can vote.
import { describe, expect, it } from "vitest";
import type { DrawingPromptContent } from "@opg/sdk";
import { LEFT_PLAYER_GRACE_MS } from "@opg/sdk";
import { openBotSession, type BotSession } from "@opg/sdk/testing";
import { doodleBluff, drawingIdOf, REVEAL_MS, VOTE_MS, type DoodleAction, type DoodleState } from "./index";

const CONTENT: DrawingPromptContent = {
  kind: "drawing-prompts",
  items: Array.from({ length: 24 }, (_, i) => ({
    id: `prompt-${i}`,
    prompt: `drawing number ${i}`,
    houseTitles: [`house ${i} a`, `house ${i} b`, `house ${i} c`, `house ${i} d`],
  })),
};
const NOW = 1000;

function stateOf({ room }: BotSession): DoodleState {
  return JSON.parse(room.snapshot().data).game.state;
}

function act({ room }: BotSession, playerId: string, action: DoodleAction, now: number): void {
  room.handle({ kind: "player", playerId }, { t: "game-action", action }, now);
}

/** Four players past the draw phase, with the first drawing on stage. */
function titling(seed: number): BotSession {
  const session = openBotSession({ game: doodleBluff, content: CONTENT, players: 4, seed });
  for (const id of session.playerIds) {
    for (const slot of [0, 1] as const) {
      const drawingId = drawingIdOf(id, slot);
      act(session, id, { type: "strokes", drawingId, from: 0, strokes: [{ c: 0, d: 10, g: 0, p: [1, 1, 2, 2] }] }, NOW);
      act(session, id, { type: "doodle-done", drawingId }, NOW);
    }
  }
  return session;
}

/** The VIP's own drawing is on stage, so they are the artist and can still skip once alone. */
function titlingForTheVip() {
  for (let seed = 1; seed <= 100; seed += 1) {
    const session = titling(seed);
    const { phase, currentDrawingId, drawings } = stateOf(session);
    const [vipId = "", ...writers] = session.playerIds;
    if (phase === "title" && drawings[currentDrawingId ?? ""]?.artistId === vipId) return { session, vipId, writers };
  }
  throw new Error("no seed puts the VIP's drawing on stage first");
}

/** Two of the three writers send a title, every writer's phone drops, and the VIP skips. */
function skippedWithTwoTitles() {
  const { session, vipId, writers } = titlingForTheVip();
  const authors = writers.slice(0, 2);
  const drawingId = stateOf(session).currentDrawingId;
  for (const id of authors) act(session, id, { type: "title", text: `by ${id}` }, NOW);
  for (const id of writers) session.room.setConnected(id, false, NOW);
  session.room.handle({ kind: "player", playerId: vipId }, { t: "skip-phase" }, NOW);
  return { session, writers, authors, drawingId };
}

/** Comes back by token and votes for the real title. */
function returnAndVote(session: BotSession, playerId: string, now: number): void {
  session.room.handle({ kind: "anonymous" }, { t: "join", name: "Back", token: session.tokens.get(playerId) }, now);
  const truth = stateOf(session).options?.find((option) => option.isTruth);
  if (truth === undefined) throw new Error("no truth on the ballot");
  act(session, playerId, { type: "vote", optionId: truth.id }, now);
}

describe("titles already sent when only the artist is still connected", () => {
  it("reach the ballot when the VIP skips", () => {
    const { session, authors, drawingId } = skippedWithTwoTitles();
    const state = stateOf(session);
    expect(state.phase).toBe("vote");
    expect(state.currentDrawingId).toBe(drawingId);
    expect(new Set(state.options?.flatMap((option) => option.authorId ?? []))).toEqual(new Set(authors));
  });

  it("still lets the VIP skip a drawing nobody has titled", () => {
    const { session, vipId, writers } = titlingForTheVip();
    const { currentDrawingId } = stateOf(session);
    for (const id of writers) session.room.setConnected(id, false, NOW);
    session.room.handle({ kind: "player", playerId: vipId }, { t: "skip-phase" }, NOW);
    const next = stateOf(session);
    expect(next.phase).toBe("title");
    expect(next.currentDrawingId).not.toBe(currentDrawingId);
    expect(next.shownCount).toBe(1);
  });

  it("are voted on and revealed on the usual timers while nobody comes back", () => {
    const { session, drawingId } = skippedWithTwoTitles();
    const voteEnds = NOW + VOTE_MS;
    expect(session.room.nextDeadline()).toBe(voteEnds);
    session.room.tick(voteEnds);
    expect(stateOf(session).phase).toBe("reveal");
    expect(session.room.nextDeadline()).toBe(voteEnds + REVEAL_MS);
    session.room.tick(voteEnds + REVEAL_MS);
    expect(stateOf(session).phase).toBe("title");
    expect(stateOf(session).currentDrawingId).not.toBe(drawingId);
  });

  it("can be voted on by everyone who comes back, and the vote ends with the last of them", () => {
    const { session, writers } = skippedWithTwoTitles();
    const [first = "", ...rest] = writers;
    returnAndVote(session, first, NOW + 5000);
    expect(stateOf(session).phase).toBe("vote");
    // Only absent players are left, so the vote now waits no longer than the grace.
    expect(session.room.nextDeadline()).toBe(NOW + 5000 + LEFT_PLAYER_GRACE_MS);
    for (const id of rest) returnAndVote(session, id, NOW + 7000);
    expect(stateOf(session).phase).toBe("reveal");
    expect(new Set(stateOf(session).reveal?.foundByIds)).toEqual(new Set(writers));
  });

  it("are shown to a player who comes back during the reveal, who then plays the next round", () => {
    const { session, writers } = skippedWithTwoTitles();
    const [first = ""] = writers;
    session.room.tick(NOW + VOTE_MS);
    const back = NOW + VOTE_MS + 2000;
    session.room.handle({ kind: "anonymous" }, { t: "join", name: "Back", token: session.tokens.get(first) }, back);
    expect(session.room.playerView(first, back).game?.view).toMatchObject({ phase: "reveal" });
    expect(session.room.nextDeadline()).toBe(NOW + VOTE_MS + REVEAL_MS);
    session.room.tick(NOW + VOTE_MS + REVEAL_MS);
    expect(stateOf(session).phase).toBe("title");
    expect(stateOf(session).playerIds).toContain(first);
  });
});
