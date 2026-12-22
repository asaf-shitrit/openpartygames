import { describe, expect, it } from "vitest";
import {
  isCaught,
  isCloseGuess,
  isStealingGuess,
  normalizeAnswer,
  revealOutcome,
  scoreWord,
  tallyVotes,
  topVoted,
} from "./rules";

const A = "a";
const B = "b";
const C = "c";
const IDS = [A, B, C];

describe("tallyVotes", () => {
  it("groups voters under their target", () => {
    expect(tallyVotes({ [A]: B, [C]: B })).toEqual({ [B]: [A, C] });
  });
});

describe("topVoted", () => {
  it("returns nobody for an empty tally", () => {
    expect(topVoted({}, IDS)).toEqual([]);
  });

  it("ignores players with no votes", () => {
    expect(topVoted({ [B]: [A] }, IDS)).toEqual([B]);
  });

  it("returns the single highest scorer", () => {
    expect(topVoted({ [A]: [B], [C]: [A, B] }, IDS)).toEqual([C]);
  });

  it("returns every tied leader in playerIds order", () => {
    expect(topVoted({ [C]: [A], [A]: [B] }, IDS)).toEqual([A, C]);
  });
});

describe("isCaught", () => {
  it("is true only when the imposter is the unique top vote-getter", () => {
    expect(isCaught({ [B]: [A, C] }, B, IDS)).toBe(true);
    expect(isCaught({ [A]: [B, C] }, B, IDS)).toBe(false);
    expect(isCaught({ [A]: [B], [B]: [C] }, B, IDS)).toBe(false);
    expect(isCaught({}, B, IDS)).toBe(false);
  });
});

describe("revealOutcome", () => {
  it("is caught when the imposter is the unique top vote-getter", () => {
    expect(revealOutcome({ [B]: [A, C] }, B, IDS)).toEqual({ kind: "caught" });
  });

  it("names the accused when someone else takes the most votes", () => {
    expect(revealOutcome({ [A]: [B, C] }, B, IDS)).toEqual({
      kind: "wrong",
      accusedId: A,
    });
  });

  it("is a tie when the top vote is shared", () => {
    expect(revealOutcome({ [A]: [B], [B]: [C] }, C, IDS)).toEqual({
      kind: "tie",
      tiedIds: [A, B],
    });
  });

  it("is never caught when the imposter is part of a tie", () => {
    const outcome = revealOutcome({ [A]: [B], [C]: [A] }, C, IDS);
    expect(outcome).toEqual({ kind: "tie", tiedIds: [A, C] });
    expect(outcome.kind).not.toBe("caught");
  });

  it("is no-votes when nobody got a vote", () => {
    expect(revealOutcome({}, C, IDS)).toEqual({ kind: "no-votes" });
  });
});

describe("scoreWord", () => {
  const word = { crew: "giraffe", decoy: "zebra", imposterId: B };
  const oneSpotter = { [B]: [A], [C]: [B] };

  it("pays the imposter 1000 and nobody else on an escape", () => {
    const escaped = { caught: false, guessCorrect: null };
    expect(scoreWord(word, escaped, oneSpotter, IDS)).toEqual({ [A]: 0, [B]: 1000, [C]: 0 });
  });

  it("pays a steal 500 and only the players who voted for the imposter 250", () => {
    const stolen = { caught: true, guessCorrect: true };
    expect(scoreWord(word, stolen, oneSpotter, IDS)).toEqual({ [A]: 250, [B]: 500, [C]: 0 });
  });

  it("pays only the players who voted for the imposter 500 when the guess is wrong", () => {
    const missed = { caught: true, guessCorrect: false };
    expect(scoreWord(word, missed, oneSpotter, IDS)).toEqual({ [A]: 500, [B]: 0, [C]: 0 });
  });

  it("does not put a departed voter back on the scoreboard", () => {
    const stolen = { caught: true, guessCorrect: true };
    expect(scoreWord(word, stolen, oneSpotter, [B, C])).toEqual({ [B]: 500, [C]: 0 });
  });
});

/** isCloseGuess, checked both ways round: matching never depends on which side is the guess. */
function close(a: string, b: string): boolean {
  expect(isCloseGuess(b, a)).toBe(isCloseGuess(a, b));
  return isCloseGuess(a, b);
}

describe("isCloseGuess", () => {
  it("takes the same word however it is cased, spaced or punctuated", () => {
    expect(close("  The GIRAFFE! ", "giraffe")).toBe(true);
    expect(close("cat", "cat")).toBe(true);
  });

  it("takes an English singular or plural on either side", () => {
    expect(close("pancakes", "pancake")).toBe(true);
    expect(close("cats", "cat")).toBe(true);
    expect(close("boxes", "box")).toBe(true);
  });

  it("does not read a short word's last s as a plural", () => {
    expect(close("gas", "ga")).toBe(false);
  });

  it("takes Hebrew's leading article on either side", () => {
    expect(close("הפיצה", "פיצה")).toBe(true);
    expect(close("הים", "ים")).toBe(true);
  });

  it("takes one missing, extra, wrong or swapped letter in a longer word", () => {
    expect(close("girafe", "giraffe")).toBe(true);
    expect(close("girraffe", "giraffe")).toBe(true);
    expect(close("girafge", "giraffe")).toBe(true);
    expect(close("girfafe", "giraffe")).toBe(true);
    expect(close("iraffe", "giraffe")).toBe(true);
    expect(close("igraffe", "giraffe")).toBe(true);
    expect(close("giraffw", "giraffe")).toBe(true);
    expect(close("giraffex", "giraffe")).toBe(true);
    expect(close("שוקולס", "שוקולד")).toBe(true);
  });

  it("rejects two typos", () => {
    expect(close("girafges", "giraffe")).toBe(false);
    expect(close("gorafge", "giraffe")).toBe(false);
    expect(close("igrafef", "giraffe")).toBe(false);
  });

  it("rejects one edit when either word is short", () => {
    expect(close("cat", "car")).toBe(false);
    expect(close("bear", "pear")).toBe(false);
    expect(close("bread", "brad")).toBe(false);
    expect(close("plane", "plant")).toBe(true);
  });

  it("rejects a different word", () => {
    expect(close("zebra", "giraffe")).toBe(false);
  });
});

describe("isStealingGuess", () => {
  const hotel = { crew: "hotel", decoy: "hostel", imposterId: B };
  const hostel = { crew: "hostel", decoy: "hotel", imposterId: B };

  it("never takes the imposter's own decoy, even one letter from the crew's word", () => {
    expect(isStealingGuess("hostel", hotel)).toBe(false);
    expect(isStealingGuess("The Hotel!", hostel)).toBe(false);
  });

  it("takes the crew's word in a pair that close", () => {
    expect(isStealingGuess("hotel", hotel)).toBe(true);
    expect(isStealingGuess("hostel", hostel)).toBe(true);
  });

  it("still forgives a typo of the crew's word that is not the decoy", () => {
    expect(isStealingGuess("hotal", hotel)).toBe(true);
    expect(isStealingGuess("hostal", hostel)).toBe(true);
  });

  it("judges an ordinary pair by the crew's word alone", () => {
    const giraffe = { crew: "giraffe", decoy: "zebra", imposterId: B };
    expect(isStealingGuess("girafe", giraffe)).toBe(true);
    expect(isStealingGuess("zebra", giraffe)).toBe(false);
    expect(isStealingGuess("lion", giraffe)).toBe(false);
  });
});

describe("normalizeAnswer", () => {
  it("treats a word typed without its apostrophe as the same word", () => {
    expect(normalizeAnswer("קפוצינו")).toBe(normalizeAnswer("קפוצ'ינו"));
    expect(normalizeAnswer("גחנון")).toBe(normalizeAnswer("ג'חנון"));
    expect(normalizeAnswer("dont")).toBe(normalizeAnswer("Don't"));
  });

  it("treats every apostrophe the phone keyboards type as the same one", () => {
    const plain = normalizeAnswer("ג'חנון");
    expect(normalizeAnswer("ג\u05F3חנון")).toBe(plain);
    expect(normalizeAnswer("ג\u2019חנון")).toBe(plain);
  });

  it("still splits words on other punctuation", () => {
    expect(normalizeAnswer("ice-cream")).toBe("ice cream");
  });
});
