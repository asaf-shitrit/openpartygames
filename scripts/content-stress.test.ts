// The worst-case fixtures are only worst-case while they stay worse than the packs.
//
// Each game's preview.ts exports STRESS_TEXT: the longest content string its fixtures carry.
// The layout suite measures those fixtures, so a pack that ships something longer would walk
// straight past every layout invariant we have. This fails the moment that happens, and says
// which pack did it, so the fixture is raised before the content ships.
//
// This holds the fixture to character count, not rendered width — layout does not actually
// care about characters, it cares about pixels, and a word can be wider than a longer one
// because it leans on wide letters like w and m. That gap is real: see
// e2e/layout/content-width.spec.ts, which holds the same fixtures against the same packs by
// rendered width, in the real fonts, in a browser (this Vitest project has no browser; happy-dom
// reports every rect as zero, per CLAUDE.md, so it cannot measure width). This test stays
// anyway, as a cheap first line of defence: it runs in `pnpm test`, with no browser and no dev
// server, so a pack that grows past the fixture fails in seconds, long before anyone runs the
// slower layout suite — character count is a close enough proxy to catch most growth
// immediately, even though it is not the whole truth.
//
// Imposter is compared by its longest WORD, every other game by its longest whole VALUE. The
// difference matters: imposter's crew/decoy renders through fitTextSize
// (packages/ui/src/text-fit.ts), which only ever looks at the single longest word in the text —
// a 12-character word like "thunderstorm" forces a smaller size than a 9-character word does,
// regardless of how many other words sit next to it. Comparing whole values hid this: "flight
// attendant" (17 characters, longest word "attendant" at 9) looked like the worst case next to
// "thunderstorm" (12 characters, and its own longest word, since it has no space in it), so a
// pack that already shipped "thunderstorm" was passing this guard by a metric fitTextSize never
// actually uses. The other games render their prompts as plain wrapped text at a fixed
// size, with no per-word sizer, so the whole value's length remains the fixture's job to cover
// there — this file does not compare longest-word-across-games, only game by game.
//
// Which games there are, what each one shows and how it is compared all live in pack-content.ts.
import { describe, expect, it } from "vitest";
import { GAME_CONTENT, measuredText, packTexts, type GameContent } from "./pack-content";

/** Null when the fixture still covers the packs; otherwise what to do about it. */
function complaintFor(game: GameContent): string | null {
  const [first, ...rest] = packTexts(game);
  if (first === undefined) return `no pack content found for ${game.id}`;
  let longest = first;
  for (const each of rest) if (each.measured.length > longest.measured.length) longest = each;
  const stressMeasured = measuredText(game.stress, game);
  if (stressMeasured.length >= longest.measured.length) return null;
  const what = game.metric === "word" ? `its longest word, "${longest.measured}", is` : "it is";
  return (
    `packs/${game.folder}/${longest.file} ships "${longest.text}" — ${what} ` +
    `${longest.measured.length} characters — but the worst-case fixture only carries ` +
    `${stressMeasured.length} (from "${game.stress}"). Raise STRESS_TEXT in ` +
    `games/${game.id}/src/ui/preview.ts, then rerun pnpm e2e:layout.`
  );
}

describe("worst-case fixtures cover the packs", () => {
  for (const game of GAME_CONTENT) {
    it(`${game.id}: STRESS_TEXT is at least as long as anything its packs ship`, () => {
      expect(complaintFor(game)).toBeNull();
    });
  }
});
