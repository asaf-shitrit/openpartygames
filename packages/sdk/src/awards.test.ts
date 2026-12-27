import { describe, expect, it } from "vitest";
import { topAward } from "./awards";

describe("topAward", () => {
  it("goes to the highest count, and carries it", () => {
    expect(topAward("best-liar", { p1: 2, p2: 5, p3: 3 }, 2)).toEqual({ id: "best-liar", playerIds: ["p2"], value: 5 });
  });

  it("is shared on a tie", () => {
    expect(topAward("best-liar", { p1: 4, p2: 1, p3: 4 }, 2)?.playerIds).toEqual(["p1", "p3"]);
  });

  it("goes to nobody below the threshold", () => {
    expect(topAward("best-liar", { p1: 1, p2: 0 }, 2)).toBeNull();
    expect(topAward("best-liar", {}, 2)).toBeNull();
  });
});
