// The safety suite's own tests: a sound little game passes every rule, and each mistake planted in
// it is caught, by the rule that should catch it and in words that say where to look.
import { describe, expect, it } from "vitest";
import { pickSafety, type Flaw } from "../fixtures/pick-game";
import type { WordPairContent } from "../types";
import { changedField, firstDifference } from "./diff";
import { rehearse, SAFETY_RULES, safetyRuns, type AnyGameSafety } from "./index";
import { spread } from "./rehearsal";
import { MAX_SAVED_ROOM_BYTES } from "./size";
import { Table } from "./table";

/** What one rule says about an entry, at a table that can lose a player and still play on. */
function verdict(safety: AnyGameSafety, rule: string): string[] {
  const found = SAFETY_RULES.find(({ name }) => name === rule);
  if (found === undefined) throw new Error(`no rule "${rule}"`);
  return found.check(rehearse({ safety, players: 4, sharedScreen: true }));
}

function tableNames(safety: AnyGameSafety): string[] {
  return safetyRuns(safety).map(({ name }) => name);
}

const SENT = "what a player sends stays secret until its reveal";
const DEALT = "what the game deals stays secret until its reveal";
const RETURNS = "a returning player gets the seat, the screen and the deadline back";
const LEAVES = "the game goes on without whoever leaves";
const RESTORES = "a restored room plays on as if never interrupted";
const TIMERS = "every phase ends by itself";
const BAD_INPUT = "bad input changes nothing";
const SCORES = "points land with their reveal and add up";
const SIZE = "messages and the saved room stay under their limits";

const PLANTED: ReadonlyArray<[flaw: Flaw, rule: string, says: string]> = [
  ["shows live picks", SENT, '"pick" sent in "pick" changes the TV\'s `game.view.picks'],
  ["marks the answer", DEALT, 'the right answer shows in the TV\'s `game.view.answer` in "pick"'],
  ["keeps a returning player's lost time", RETURNS, "a player back after a second finds"],
  ["waits in full for a missing player", RETURNS, "s for a player who is gone"],
  ["forgets the pick of a player who drops", RETURNS, "a returning player's screen changed"],
  ["cuts the reveal short", RETURNS, "the phase is cut short when a player with nothing left to do drops"],
  ["stops its clock on a kick", LEAVES, "a player is kicked: the game got stuck in"],
  ["keeps a kicked player's score", LEAVES, "do not list exactly the players still in the game"],
  ["ends when a player drops", LEAVES, "leaves for good: the game got stuck in"],
  ["keeps a Set in its state", RESTORES, 'a room restored in "pick" plays on differently: `game.view.extra` on the TV'],
  ["keeps a Set no screen shows", RESTORES, "`game.state.ballast` in the saved room"],
  ["has a reveal without a clock", TIMERS, 'with nobody playing, the game got stuck in "reveal"'],
  ["has a phase no one reaches", TIMERS, 'no bot game ever reached "encore"'],
  ["takes a pick of nothing", BAD_INPUT, '"pick" with "nobody-here" as its choice changed the room'],
  ["throws on a pick of nothing", BAD_INPUT, '"pick" with "constructor" as its choice threw Error: no such option'],
  ["marks its state on a pick it refuses", BAD_INPUT, "changed the saved room without a word"],
  ["takes a second pick", BAD_INPUT, '"pick" sent twice changed the room'],
  ["takes a pick in the reveal", BAD_INPUT, '"pick" sent in "reveal" changed the room'],
  ["pays as players pick", SCORES, 'a total changed in the middle of "pick"'],
  ["pays more than it shows", SCORES, '"reveal" shows a player 0 points and adds 1'],
  ["pays once more at the end", SCORES, 'the final scores differ from the last totals shown in "reveal"'],
  ["shows phones the old totals", SCORES, 'a phone and the TV show different totals in "reveal"'],
  ["reworks the points after a kick", SCORES, 'the points shown changed in the middle of "reveal"'],
  ["never pays", SCORES, "nobody scored in any game"],
  ["sends too much", SIZE, "a screen is sent"],
  ["saves too much", SIZE, `bytes, over ${MAX_SAVED_ROOM_BYTES}`],
  ["has a bot that sends too much", SIZE, "characters, over 4096"],
];

describe("the safety suite", () => {
  for (const { name, setting, rules } of safetyRuns(pickSafety())) {
    it(`passes a sound game: ${name}`, () => {
      const rehearsal = rehearse(setting);
      expect(rules.flatMap(({ check }) => check(rehearsal))).toEqual([]);
    });
  }

  for (const [flaw, rule, says] of PLANTED) {
    it(`catches a game that ${flaw}`, () => {
      expect(verdict(pickSafety(flaw), rule).join("\n")).toContain(says);
    });
  }

  it("has a planted mistake for every rule", () => {
    expect(new Set(PLANTED.map(([, rule]) => rule))).toEqual(new Set(SAFETY_RULES.map(({ name }) => name)));
  });

  it("refuses an entry whose secrets are never put to the test", () => {
    const entry = pickSafety();
    expect(verdict({ ...entry, dealt: { "a word": { change: () => null } } }, DEALT)).toEqual([
      "a word was never a secret: `change` returned nothing new",
    ]);
    const shownAtOnce = { ...entry, actions: { ...entry.actions, pick: { shownIn: ["pick", "reveal"] } } };
    expect(verdict(shownAtOnce, SENT)).toEqual([expect.stringContaining('"pick" was never compared')]);
  });

  it("lets a phase wait in full for a missing player when the game says so", () => {
    const entry = { ...pickSafety("waits in full for a missing player"), waitsInFull: ["pick"] };
    expect(verdict(entry, RETURNS)).toEqual([]);
  });

  it("runs the smallest, a middle and the largest table, and phones only where the game allows it", () => {
    const entry = pickSafety();
    expect(tableNames(entry)).toEqual([
      "3 players, with a TV",
      "3 players, phones only",
      "4 players, with a TV",
      "4 players, phones only",
      "5 players, with a TV",
      "5 players, phones only",
    ]);
    expect(tableNames({ ...entry, game: { ...entry.game, noTv: false, maxPlayers: 3 } })).toEqual(["3 players, with a TV"]);
  });
});

describe("Table", () => {
  it("says what the room answered when the game cannot start", () => {
    const content: WordPairContent = { kind: "word-pairs", items: [{ crew: "tea", decoy: "coffee" }] };
    const open = () => Table.open({ safety: pickSafety(), content, players: 2, seed: 1, sharedScreen: true });
    expect(open).toThrow("start-game did not request content");
  });
});

describe("changedField", () => {
  const text = JSON.stringify;

  it("names the first field that differs, three keys deep", () => {
    expect(changedField(text({ a: 1, b: { c: { d: { e: 1 } } } }), text({ a: 1, b: { c: { d: { e: 2 } } } }))).toBe("b.c.d");
    expect(changedField(text({ a: [] }), text({ a: {} }))).toBe("a");
    expect(changedField(text({ a: [1] }), text({ a: [1, 2] }))).toBe("a.1");
    expect(changedField(text({ a: null }), text({}))).toBe("a");
  });

  it("takes the same fields in another order for the same, and firstDifference does not", () => {
    const [one, other] = [text({ a: 1, b: 2 }), text({ b: 2, a: 1 })];
    expect(changedField(one, other)).toBeNull();
    expect(firstDifference(one, other)).toBe("the order of its fields");
    expect(firstDifference(one, one)).toBeNull();
  });
});

describe("spread", () => {
  it("keeps the first and the last, and everything when there is little", () => {
    expect(spread([1, 2, 3, 4, 5], 3)).toEqual([1, 3, 5]);
    expect(spread([1, 2], 3)).toEqual([1, 2]);
  });
});
