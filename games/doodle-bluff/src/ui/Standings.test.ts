import { describe, expect, it } from "vitest";
import { standingsOf } from "./Standings";

describe("standingsOf", () => {
  it("sorts by total and shares a place on a tie", () => {
    expect(standingsOf(["a", "b", "c", "d"], { a: 500, b: 1500, c: 500, d: 0 })).toEqual([
      { id: "b", place: 1, total: 1500 },
      { id: "a", place: 2, total: 500 },
      { id: "c", place: 2, total: 500 },
      { id: "d", place: 4, total: 0 },
    ]);
  });

  it("counts a player with no points yet as zero", () => {
    expect(standingsOf(["a"], {})).toEqual([{ id: "a", place: 1, total: 0 }]);
  });
});
