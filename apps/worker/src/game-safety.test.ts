// Runs the shared safety suite (@opg/sdk/safety) over every game the Worker ships. A game joins by
// adding its entry to SAFETY in fixtures/safety-entries.ts; one that is in GAMES without an entry
// fails the first test here. How to write an entry: "The safety suite" in CONTRIBUTING.md.
import { rehearse, safetyRuns, type AnyGameSafety, type Rehearsal } from "@opg/sdk/safety";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SAFETY } from "./fixtures/safety-entries";
import { GAMES } from "./games";

/** Each rule takes a second or so of work. A busy machine can stretch that a long way. */
const TIMEOUT_MS = 60_000;

/** The entries on newly loaded code, down to the SDK, as a restarted Worker has it. */
async function freshEntries(): Promise<AnyGameSafety[]> {
  vi.resetModules();
  const fresh = await import("./fixtures/safety-entries");
  return fresh.SAFETY;
}

const FRESH = [await freshEntries(), await freshEntries()];

function freshCopiesOf({ game }: AnyGameSafety): AnyGameSafety[] {
  return FRESH.flatMap((entries) => entries.filter((entry) => entry.game.id === game.id));
}

describe("game safety", () => {
  it("covers every registered game", () => {
    expect(SAFETY.map((entry) => entry.game)).toEqual(GAMES);
  });

  it.each(SAFETY.map((entry) => [entry.game.id, entry] as const))("loads %s afresh", (_id, entry) => {
    expect(new Set([entry, ...freshCopiesOf(entry)].map(({ game }) => game)).size).toBe(3);
  });

  for (const entry of SAFETY) {
    for (const { name: table, setting, rules } of safetyRuns(entry, freshCopiesOf(entry))) {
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
