import { describe, expect, it } from "vitest";
import { cardDensity } from "./card-density";

describe("cardDensity", () => {
  it("shrinks the cards as the list grows, and never grows them back", () => {
    const counts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(counts.map(cardDensity)).toEqual([
      "wide",
      "wide",
      "dense",
      "dense",
      "dense",
      "snug",
      "compact",
      "compact",
      "compact",
      "compact",
    ]);
  });
});
