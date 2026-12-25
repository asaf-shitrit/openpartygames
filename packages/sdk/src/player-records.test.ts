import { describe, expect, it } from "vitest";
import { addPoints, survivingVotes, withoutKey } from "./player-records";

describe("addPoints", () => {
  it("adds what each player gained, and leaves the scores it was given alone", () => {
    const scores = { p1: 100, p2: 0 };
    expect(addPoints(scores, { p1: 50, p2: 25 })).toEqual({ p1: 150, p2: 25 });
    expect(scores).toEqual({ p1: 100, p2: 0 });
  });

  it("keeps a player who gained nothing", () => {
    expect(addPoints({ p1: 100, p2: 7 }, { p1: 50 })).toEqual({ p1: 150, p2: 7 });
  });

  it("never adds a player who is not on the scoreboard", () => {
    expect(addPoints({ p1: 100 }, { p1: 50, gone: 999 })).toEqual({ p1: 150 });
  });
});

describe("withoutKey", () => {
  it("drops one key, and leaves the record it was given alone", () => {
    const votes = { p1: "p2", p2: "p1" };
    expect(withoutKey(votes, "p1")).toEqual({ p2: "p1" });
    expect(votes).toEqual({ p1: "p2", p2: "p1" });
  });

  it("changes nothing when the key is not there", () => {
    expect(withoutKey({ p1: 1 }, "p2")).toEqual({ p1: 1 });
  });
});

describe("survivingVotes", () => {
  it("drops the player's own vote and every vote for them", () => {
    expect(survivingVotes({ p1: "p2", p2: "p3", p3: "p1", p4: "p3" }, "p1")).toEqual({ p2: "p3", p4: "p3" });
  });

  it("keeps a vote a player cast for themselves", () => {
    expect(survivingVotes({ p1: "p1", p2: "p1" }, "p2")).toEqual({ p1: "p1" });
  });
});
