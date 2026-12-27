import { describe, expect, it } from "vitest";
import { DICTIONARIES, gameBlurb, gameLandingBlurb, gameName } from "@opg/i18n";
import type { Locale } from "@opg/i18n";
import { LANDING_GAMES } from "../games";
import { landingGamesUpTo, roomGamesUpTo } from "./made-up-games";

const LOCALES: Locale[] = ["en", "he"];
const MADE_UP_COUNT = 5;

function longest(texts: string[]): number {
  return Math.max(...texts.map((text) => text.length));
}

describe("the made-up games", () => {
  it("never share an id with a game that ships", () => {
    const real = new Set(LANDING_GAMES.map((game) => game.id));
    const madeUp = landingGamesUpTo(MADE_UP_COUNT, "en", []).map((game) => game.id);
    expect(madeUp).toHaveLength(MADE_UP_COUNT);
    expect(madeUp.filter((id) => real.has(id))).toEqual([]);
  });

  it("make up the count with real games after the made-up ones", () => {
    const ids = landingGamesUpTo(MADE_UP_COUNT + 1, "en", LANDING_GAMES).map((game) => game.id);
    expect(ids).toHaveLength(MADE_UP_COUNT + 1);
    expect(ids.at(-1)).toBe(LANDING_GAMES[0]?.id);
  });

  // The layout suite measures these in place of games that do not exist yet, so they have to stay
  // the worst case: raise the made-up copy when a shipped game's grows past it.
  it.each(LOCALES)("carry copy at least as long as every shipped game's, in %s", (locale) => {
    const t = DICTIONARIES[locale];
    const room = roomGamesUpTo(MADE_UP_COUNT, locale, []);
    const landing = landingGamesUpTo(MADE_UP_COUNT, locale, []);
    const shipped = {
      name: longest(LANDING_GAMES.map((game) => gameName(t, game.id, game.name))),
      blurb: longest(LANDING_GAMES.map((game) => gameBlurb(t, game.id, game.blurb))),
      landing: longest(LANDING_GAMES.map((game) => gameLandingBlurb(t, game.id, game.blurb))),
    };
    expect(longest(room.map((game) => game.name))).toBeGreaterThanOrEqual(shipped.name);
    expect(longest(room.map((game) => game.blurb))).toBeGreaterThanOrEqual(shipped.blurb);
    expect(longest(landing.map((game) => game.blurb))).toBeGreaterThanOrEqual(shipped.landing);
  });
});
