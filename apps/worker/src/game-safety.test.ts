// Runs the shared safety suite (@opg/sdk/safety) over every game the Worker ships. A game joins by
// adding its entry to SAFETY; one that is in GAMES without an entry fails the first test here.
// How to write an entry: "The safety suite" in CONTRIBUTING.md.
import { doodleBluffSafety } from "@opg/game-doodle-bluff/safety";
import { imposterSafety } from "@opg/game-imposter/safety";
import { mostLikelyToSafety } from "@opg/game-most-likely-to/safety";
import { realOrNahSafety } from "@opg/game-real-or-nah/safety";
import { sketchPhoneSafety } from "@opg/game-sketch-phone/safety";
import { rehearse, safetyRuns, type AnyGameSafety, type Rehearsal } from "@opg/sdk/safety";
import { beforeAll, describe, expect, it } from "vitest";
import { GAMES } from "./games";

/** Each rule takes a second or so of work. A busy machine can stretch that a long way. */
const TIMEOUT_MS = 60_000;

const SAFETY: AnyGameSafety[] = [imposterSafety, realOrNahSafety, mostLikelyToSafety, doodleBluffSafety, sketchPhoneSafety];

describe("game safety", () => {
  it("covers every registered game", () => {
    expect(SAFETY.map((entry) => entry.game)).toEqual(GAMES);
  });

  for (const entry of SAFETY) {
    for (const { name: table, setting, rules } of safetyRuns(entry)) {
      describe(`${entry.game.id}, ${table}`, { timeout: TIMEOUT_MS }, () => {
        let rehearsal: Rehearsal;
        beforeAll(() => {
          rehearsal = rehearse(setting);
        }, TIMEOUT_MS);

        for (const { name, check } of rules) {
          it(`rule: ${name}`, () => {
            expect(check(rehearsal)).toEqual([]);
          });
        }
      });
    }
  }
});
