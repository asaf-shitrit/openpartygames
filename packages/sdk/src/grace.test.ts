import { describe, expect, it } from "vitest";
import {
  everyoneDone,
  graceDeadline,
  LEFT_PLAYER_GRACE_MS,
  onlyAbsentLeft,
  pullInDeadline,
  restoreDeadline,
  type PhaseWait,
} from "./grace";

describe("pullInDeadline", () => {
  it("shortens a far deadline to now plus the grace", () => {
    const state = { deadline: 100_000, tag: "x" };
    expect(pullInDeadline(state, 1_000)).toEqual({
      deadline: 1_000 + LEFT_PLAYER_GRACE_MS,
      graceRestore: { from: 1_000 + LEFT_PLAYER_GRACE_MS, to: 100_000 },
      tag: "x",
    });
  });

  it("sets the grace when the phase had no deadline", () => {
    expect(pullInDeadline({ deadline: null }, 5).deadline).toBe(
      5 + LEFT_PLAYER_GRACE_MS,
    );
  });

  it("never pushes a nearer deadline out, and returns the same object", () => {
    const state = { deadline: 3_000 };
    expect(pullInDeadline(state, 1_000)).toBe(state);
  });
});

describe("restoreDeadline", () => {
  it("gives the original deadline back after a pull-in", () => {
    const pulled = pullInDeadline({ deadline: 100_000 }, 1_000);
    expect(restoreDeadline(pulled, 3_000)).toEqual({ deadline: 100_000 });
  });

  it("restores a phase that had no deadline to none", () => {
    const pulled = pullInDeadline<{ deadline: number | null }>({ deadline: null }, 5);
    expect(restoreDeadline(pulled, 6).deadline).toBeNull();
  });

  it("returns the same object when nothing was pulled in", () => {
    const state = { deadline: 50_000 };
    expect(restoreDeadline(state, 1_000)).toBe(state);
  });

  it("keeps the grace when the original deadline has passed", () => {
    const pulled = pullInDeadline({ deadline: 5_000 }, 1_000);
    expect(restoreDeadline(pulled, 9_000)).toBe(pulled);
  });

  it("restores nothing once the grace has run out", () => {
    const pulled = pullInDeadline({ deadline: 100_000 }, 1_000);
    const over = 1_000 + LEFT_PLAYER_GRACE_MS;
    expect(restoreDeadline(pulled, over)).toBe(pulled);
    expect(restoreDeadline(pulled, over - 1).deadline).toBe(100_000);
  });

  it("ignores a stale mark once the deadline moved on", () => {
    const pulled = pullInDeadline({ deadline: 100_000 }, 1_000);
    const next = { ...pulled, deadline: 200_000 };
    expect(restoreDeadline(next, 2_000)).toBe(next);
  });
});

/** A phase waiting for p1, p2 and p3, of whom `done` have acted. */
function waitFor(...done: string[]): PhaseWait {
  return { playerIds: ["p1", "p2", "p3"], isDone: (id) => done.includes(id) };
}

describe("everyoneDone", () => {
  it("is true only once every player waited for is done", () => {
    expect(everyoneDone(waitFor("p1", "p2"))).toBe(false);
    expect(everyoneDone(waitFor("p1", "p2", "p3"))).toBe(true);
  });

  it("is false when there is nobody to wait for", () => {
    expect(everyoneDone({ playerIds: [], isDone: () => true })).toBe(false);
  });
});

describe("onlyAbsentLeft", () => {
  it("is true once everyone connected is done", () => {
    expect(onlyAbsentLeft(waitFor("p1"), ["p1", "p2"])).toBe(false);
    expect(onlyAbsentLeft(waitFor("p1", "p2"), ["p1", "p2"])).toBe(true);
  });

  it("does not count a connected player the phase is not waiting for", () => {
    expect(onlyAbsentLeft(waitFor("p1"), ["p1", "artist"])).toBe(true);
    expect(onlyAbsentLeft(waitFor("p1"), ["artist"])).toBe(false);
  });

  it("is false when nobody is connected", () => {
    expect(onlyAbsentLeft(waitFor("p1", "p2", "p3"), [])).toBe(false);
  });
});

describe("graceDeadline", () => {
  const phase = { deadline: 100_000 };

  it("pulls the deadline in while only an absent player is missing", () => {
    const pulled = graceDeadline(phase, waitFor("p1", "p2"), { now: 1_000, connectedIds: ["p1", "p2"] });
    expect(pulled.deadline).toBe(1_000 + LEFT_PLAYER_GRACE_MS);
  });

  it("gives it back once that player is connected again", () => {
    const wait = waitFor("p1", "p2");
    const pulled = graceDeadline(phase, wait, { now: 1_000, connectedIds: ["p1", "p2"] });
    const back = graceDeadline(pulled, wait, { now: 2_000, connectedIds: ["p1", "p2", "p3"] });
    expect(back.deadline).toBe(100_000);
  });

  it("returns the same object while a connected player is still busy", () => {
    expect(graceDeadline(phase, waitFor("p1"), { now: 1_000, connectedIds: ["p1", "p2"] })).toBe(phase);
  });
});
