import { describe, expect, it } from "vitest";
import { doubledRoundsLeft, roundMultiplier } from "./final-round";

describe("roundMultiplier", () => {
  it("doubles only the last round by default, whatever the game's length", () => {
    for (const count of [1, 3, 6, 10]) {
      const multipliers = Array.from({ length: count }, (_, i) => roundMultiplier({ number: i + 1, count }));
      expect(multipliers).toEqual([...Array.from({ length: count - 1 }, () => 1), 2]);
    }
  });

  it("doubles as many closing rounds as asked", () => {
    const multipliers = [1, 2, 3, 4, 5].map((number) => roundMultiplier({ number, count: 5 }, 2));
    expect(multipliers).toEqual([1, 1, 1, 2, 2]);
  });
});

describe("doubledRoundsLeft", () => {
  it("counts the doubled rounds left, this one included", () => {
    expect(doubledRoundsLeft(2, { number: 9, count: 10 })).toBe(2);
    expect(doubledRoundsLeft(2, { number: 10, count: 10 })).toBe(1);
  });

  it("is null when the round pays normal points, even the last one", () => {
    expect(doubledRoundsLeft(1, { number: 10, count: 10 })).toBeNull();
    expect(doubledRoundsLeft(undefined, { number: 10, count: 10 })).toBeNull();
  });
});
