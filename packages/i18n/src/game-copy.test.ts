import { describe, expect, it } from "vitest";
import { en } from "./dictionary";
import { gameBlurb, gameLandingBlurb, gameName } from "./game-copy";
import { he } from "./he";

// Games depend on this package, so it cannot ask which ones there are. scripts/game-registry.test.ts
// holds every game the Worker serves to having a name and both blurbs here, in each language.
describe("game copy", () => {
  it("names a shipped game in the room's UI language", () => {
    expect(gameName(he, "imposter", "Imposter")).toBe("מתחזה");
    expect(gameName(he, "real-or-nah", "Real or Nah")).toBe("אמת או לא");
    expect(gameName(en, "doodle-bluff", "x")).toBe("Doodle Bluff");
    expect(gameName(en, "most-likely-to", "x")).toBe("Most Likely To");
    expect(gameName(en, "sketch-phone", "x")).toBe("Sketch Phone");
  });

  it("falls back to the server's text for a game it has no copy for", () => {
    expect(gameName(he, "mystery", "Mystery")).toBe("Mystery");
    expect(gameBlurb(he, "mystery", "A mystery")).toBe("A mystery");
    expect(gameLandingBlurb(he, "mystery", "A mystery")).toBe("A mystery");
  });
});
