import { describe, expect, it } from "vitest";
import { addPoints } from "./player-records";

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
