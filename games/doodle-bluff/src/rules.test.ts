import { describe, expect, it } from "vitest";
import { emptyDoodle, MAX_POINTS_PER_DOODLE, MAX_STROKES_PER_DOODLE, type Doodle, type Stroke } from "@opg/sdk";
import {
  addPoints,
  anonymizeAuthor,
  candidateOrder,
  canVoteOption,
  chunkFits,
  cleanTitle,
  computeReveal,
  galleryEntries,
  isDoneDrawing,
  nextValidDrawing,
  plannedRoundsOf,
  nonArtistIds,
  normalizeTitle,
  pointsFor,
  removeDrawing,
  titleEntriesOf,
  titleErrorOf,
  topUpWithHouseTitles,
  totalPoints,
  truthEntry,
  withoutKey,
} from "./rules";
import {
  MAX_POINTS_PER_CHUNK,
  MIN_OPTIONS,
  POINTS_PER_FOOL,
  POINTS_PER_FOUND,
  POINTS_TRUTH,
  type DoodleOption,
  type DoodleState,
  type DrawingSlot,
} from "./state";

function stroke(pointCount: number): Stroke {
  const p: number[] = [0, 0];
  for (let i = 1; i < pointCount; i += 1) p.push(1, 1);
  return { c: 0, d: 100, g: 0, p };
}

function drawing(overrides: Partial<DrawingSlot> = {}): DrawingSlot {
  return {
    artistId: "artist",
    promptId: "prompt-1",
    prompt: "a cat riding a skateboard",
    houseTitles: ["a dog on a scooter", "a squirrel driving a bus", "a hamster in a trolley", "a duck on a unicycle"],
    doodle: emptyDoodle(),
    done: false,
    ...overrides,
  };
}

function baseState(overrides: Partial<DoodleState> = {}): DoodleState {
  return {
    phase: "draw",
    playerIds: [],
    drawings: {},
    drawOrder: [],
    queueOrder: [],
    queuePos: 0,
    shownCount: 0,
    plannedRounds: 0,
    currentDrawingId: null,
    titles: {},
    titleErrors: {},
    options: null,
    votes: {},
    reveal: null,
    pointsThisRound: {},
    scores: {},
    finished: false,
    deadline: null,
    history: [],
    ...overrides,
  };
}

describe("normalizeTitle and cleanTitle", () => {
  it("lowercases, strips punctuation, drops a leading article, collapses whitespace", () => {
    expect(normalizeTitle("  The Giraffe!  ")).toBe("giraffe");
    expect(normalizeTitle("a   Cat   Riding   a Skateboard")).toBe("cat riding a skateboard");
  });

  it("reads a Hebrew title the same with or without niqqud", () => {
    expect(normalizeTitle("שָׁלוֹם")).toBe(normalizeTitle("שלום"));
    expect(titleErrorOf("שלום", {}, "p1", "שָׁלוֹם")).toBe("truth");
    expect(titleErrorOf("x", { p2: "גירפה" }, "p1", "גִּירָפָה")).toBe("duplicate");
  });

  it("joins a word at an apostrophe and composes a decomposed accent", () => {
    expect(normalizeTitle("don't stop")).toBe(normalizeTitle("dont stop"));
    expect(normalizeTitle("it\u2019s")).toBe("its");
    expect(normalizeTitle("cafe\u0301")).toBe(normalizeTitle("caf\u00e9"));
  });

  it("cleanTitle trims and collapses inner whitespace only", () => {
    expect(cleanTitle("  a   dog  ")).toBe("a dog");
  });
});

describe("titleErrorOf", () => {
  const prompt = "a cat riding a skateboard";

  it("accepts a clean, distinct title", () => {
    expect(titleErrorOf(prompt, {}, "p1", "a dog on a scooter")).toBeNull();
  });

  it("rejects empty or over-length titles as invalid", () => {
    expect(titleErrorOf(prompt, {}, "p1", "")).toBe("invalid");
    expect(titleErrorOf(prompt, {}, "p1", "x".repeat(200))).toBe("invalid");
  });

  it("rejects a title that normalizes to the truth", () => {
    expect(titleErrorOf(prompt, {}, "p1", "A Cat Riding A Skateboard")).toBe("truth");
  });

  it("rejects the Hebrew prompt with the article ה in front as the truth (#195)", () => {
    expect(titleErrorOf("דוד שמש על הגג", {}, "p1", "הדוד שמש על הגג")).toBe("truth");
    expect(titleErrorOf("הר געש", {}, "p1", "הר געש פעיל")).toBeNull();
  });

  it("accepts different emoji-only titles because they normalize to empty", () => {
    const existing = { p2: "🐸" };
    expect(titleErrorOf(prompt, existing, "p1", "🦄")).toBeNull();
  });

  it("rejects an identical emoji-only title as a duplicate", () => {
    const existing = { p2: "🐸" };
    expect(titleErrorOf(prompt, existing, "p1", "🐸")).toBe("duplicate");
  });

  it("rejects a title duplicating another player's, but not the same player's own", () => {
    const existing = { p2: "a dog on a scooter" };
    expect(titleErrorOf(prompt, existing, "p1", "a dog on a scooter")).toBe("duplicate");
    expect(titleErrorOf(prompt, existing, "p2", "a dog on a scooter")).toBeNull();
  });

  it("matches near-identical English titles as duplicates and truth", () => {
    // Leading articles, case, punctuation, apostrophes, and Unicode forms match.
    expect(titleErrorOf(prompt, {}, "p1", "the cat riding a skateboard!")).toBe("truth");
    expect(titleErrorOf(prompt, {}, "p1", "cat riding a skateboard")).toBe("truth");
    expect(titleErrorOf(prompt, { p2: "a dog on a scooter" }, "p1", "The Dog on a Scooter!")).toBe("duplicate");
    expect(titleErrorOf(prompt, { p2: "don't stop" }, "p1", "dont stop")).toBe("duplicate");
    expect(titleErrorOf(prompt, { p2: "the caf\u00e9" }, "p1", "cafe\u0301")).toBe("duplicate");
    expect(titleErrorOf(prompt, { p2: "an old-school bus" }, "p1", "old school bus")).toBe("duplicate");
  });

  it("matches near-identical Hebrew titles across ה, niqqud, geresh and gershayim", () => {
    // Attached ה on either side (single word and multi-word).
    expect(titleErrorOf("x", { p2: "כלב" }, "p1", "הכלב")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: "הכלב" }, "p1", "כלב")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: "חתול רוכב על קורקינט" }, "p1", "החתול רוכב על קורקינט")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: "החתול רוכב על קורקינט" }, "p1", "חתול רוכב על קורקינט")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: "ה-NBA" }, "p1", "NBA")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: "הר געש" }, "p1", "ההר געש")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: "ג'ירפה על אופניים" }, "p1", "גירפה על אופניים")).toBe("duplicate");
    expect(titleErrorOf("x", { p2: 'צה"ל בים' }, "p1", "צהל בים")).toBe("duplicate");
    expect(titleErrorOf("הכלב", {}, "p1", "כלב")).toBe("truth");
  });

  it("does not reject distinct English titles, including typos, plurals, or missing spaces", () => {
    expect(titleErrorOf(prompt, {}, "p1", "a bat riding a skateboard")).toBeNull();
    expect(titleErrorOf(prompt, { p2: "a dog on a scooter" }, "p1", "a hog on a scooter")).toBeNull();
    expect(titleErrorOf(prompt, { p2: "a balloon" }, "p1", "a baloon")).toBeNull();
    expect(titleErrorOf(prompt, { p2: "a dog on a scooter" }, "p1", "dogs on a scooter")).toBeNull();
    expect(titleErrorOf(prompt, { p2: "a cat on a skateboard" }, "p1", "a cat on a blue skateboard")).toBeNull();
    expect(titleErrorOf(prompt, { p2: "hot dog" }, "p1", "hotdog")).toBeNull();
    expect(titleErrorOf(prompt, { p2: "theater" }, "p1", "ater")).toBeNull();
  });

  it("does not reject distinct Hebrew titles, including typos, double ה, mid-phrase ה, or optional ו/י", () => {
    expect(titleErrorOf("כלב על חוף", {}, "p1", "כלב על גוף")).toBeNull();
    expect(titleErrorOf("x", { p2: "חתול רוכב על קורקינט" }, "p1", "חתול שוכב על קורקינט")).toBeNull();
    expect(titleErrorOf("x", { p2: "כלב" }, "p1", "ההכלב")).toBeNull();
    expect(titleErrorOf("x", { p2: "כלב על חוף" }, "p1", "כלב על החוף")).toBeNull();
    expect(titleErrorOf("x", { p2: "הר" }, "p1", "ר")).toBeNull();
    expect(titleErrorOf("x", { p2: "הר געש" }, "p1", "הר געש פעיל")).toBeNull();
    expect(titleErrorOf("x", { p2: "עיפרון" }, "p1", "עפרון")).toBeNull();
    expect(titleErrorOf("x", { p2: "אופניים" }, "p1", "אופנים")).toBeNull();
  });
});

describe("chunkFits", () => {
  it("accepts a chunk within every cap", () => {
    expect(chunkFits(emptyDoodle(), [stroke(8)])).toBe(true);
  });

  it("rejects a chunk over MAX_POINTS_PER_CHUNK", () => {
    const big = stroke(MAX_POINTS_PER_CHUNK + 2);
    expect(chunkFits(emptyDoodle(), [big])).toBe(false);
  });

  it("rejects a chunk that would push stroke count past MAX_STROKES_PER_DOODLE", () => {
    const existing: Doodle = { v: 1, s: Array.from({ length: MAX_STROKES_PER_DOODLE }, () => stroke(2)) };
    expect(chunkFits(existing, [stroke(2)])).toBe(false);
  });

  it("rejects a chunk that would push point count past MAX_POINTS_PER_DOODLE", () => {
    const existing: Doodle = { v: 1, s: [stroke(MAX_POINTS_PER_DOODLE)] };
    expect(chunkFits(existing, [stroke(2)])).toBe(false);
  });

  it("totalPoints sums point counts across strokes", () => {
    expect(totalPoints([stroke(4), stroke(6)])).toBe(10);
  });
});

describe("candidateOrder and nextValidDrawing", () => {
  it("orders every player's first drawing before anyone's second", () => {
    const drawings = Object.fromEntries(["a:0", "a:1", "b:0", "b:1", "c:0", "c:1"].map((id) => [id, drawing()]));
    expect(candidateOrder({ drawings }, ["a", "b", "c"])).toEqual(["a:0", "b:0", "c:0", "a:1", "b:1", "c:1"]);
  });

  it("queues only the drawings that were dealt", () => {
    const drawings = { "a:0": drawing(), "b:0": drawing(), "b:1": drawing() };
    expect(candidateOrder({ drawings }, ["a", "b"])).toEqual(["a:0", "b:0", "b:1"]);
  });

  function stateWithDrawings(drawings: Record<string, DrawingSlot | undefined>, queueOrder: string[]): DoodleState {
    return baseState({
      drawings: Object.fromEntries(
        Object.entries(drawings).filter((entry): entry is [string, DrawingSlot] => entry[1] !== undefined),
      ),
      queueOrder,
    });
  }

  it("skips a blank slot and a missing (kicked) one, filling in from later candidates", () => {
    const state = stateWithDrawings(
      {
        "a:0": drawing({ doodle: emptyDoodle() }), // blank
        "b:0": undefined, // kicked
        "c:0": drawing({ doodle: { v: 1, s: [stroke(2)] } }),
      },
      ["a:0", "b:0", "c:0"],
    );
    expect(nextValidDrawing(state)).toEqual({ drawingId: "c:0", queuePos: 3 });
  });

  it("returns null once the queue is exhausted", () => {
    const state = stateWithDrawings({ "a:0": drawing({ doodle: emptyDoodle() }) }, ["a:0"]);
    expect(nextValidDrawing(state)).toBeNull();
  });

  it("plannedRoundsOf counts started rounds plus showable drawings still ahead, skipping blank and kicked slots", () => {
    const valid = () => drawing({ doodle: { v: 1, s: [stroke(2)] } });
    const state = stateWithDrawings(
      { "a:0": valid(), "b:0": drawing({ doodle: emptyDoodle() }), "c:0": undefined, "a:1": valid(), "b:1": valid() },
      ["a:0", "b:0", "c:0", "a:1", "b:1", "c:1"],
    );
    expect(plannedRoundsOf(state)).toBe(3);
    expect(plannedRoundsOf({ ...state, queuePos: 1, shownCount: 1 })).toBe(3);
    expect(plannedRoundsOf({ ...state, queuePos: 4, shownCount: 2 })).toBe(3);
  });

  it("plannedRoundsOf is capped at TITLED_MAX", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `p${i}:0`);
    const drawings = Object.fromEntries(ids.map((id) => [id, drawing({ doodle: { v: 1, s: [stroke(2)] } })]));
    expect(plannedRoundsOf(stateWithDrawings(drawings, ids))).toBe(10);
  });
});

describe("removeDrawing, anonymizeAuthor, withoutKey", () => {
  it("removeDrawing drops a drawing that is not the one on stage", () => {
    const state = baseState({
      drawings: { "a:0": drawing(), "a:1": drawing() },
      drawOrder: ["a:0", "a:1"],
      currentDrawingId: "a:1",
    });
    const next = removeDrawing(state, "a:0");
    expect(next.drawings["a:0"]).toBeUndefined();
    expect(next.drawOrder).toEqual(["a:1"]);
    // The on-stage drawing is frozen.
    const frozen = removeDrawing(state, "a:1");
    expect(frozen).toBe(state);
  });

  it("anonymizeAuthor nulls only the matching author, leaving the option pickable", () => {
    const options: DoodleOption[] = [
      { id: "o1", text: "truth", authorId: null, isTruth: true },
      { id: "o2", text: "lie", authorId: "p1", isTruth: false },
    ];
    const next = anonymizeAuthor(options, "p1");
    expect(next?.find((o) => o.id === "o2")?.authorId).toBeNull();
    expect(next?.find((o) => o.id === "o1")?.authorId).toBeNull();
    expect(anonymizeAuthor(null, "p1")).toBeNull();
  });

  it("withoutKey drops exactly one key", () => {
    expect(withoutKey({ a: 1, b: 2 }, "a")).toEqual({ b: 2 });
  });
});

describe("nonArtistIds, canVoteOption, isDoneDrawing", () => {
  it("nonArtistIds excludes the artist only", () => {
    const state = baseState({ playerIds: ["p1", "p2", "p3"] });
    expect(nonArtistIds(state, "p2")).toEqual(["p1", "p3"]);
  });

  it("canVoteOption is false only when every option is the player's own", () => {
    const options: DoodleOption[] = [{ id: "o1", text: "x", authorId: "p1", isTruth: false }];
    expect(canVoteOption(options, "p1")).toBe(false);
    expect(canVoteOption(options, "p2")).toBe(true);
    expect(canVoteOption(null, "p1")).toBe(false);
  });

  it("isDoneDrawing needs only the one drawing a player was dealt", () => {
    const state = baseState({ playerIds: ["p1"], drawings: { "p1:0": drawing({ done: false }) } });
    expect(isDoneDrawing(state, "p1")).toBe(false);
    state.drawings["p1:0"] = drawing({ done: true });
    expect(isDoneDrawing(state, "p1")).toBe(true);
  });

  it("isDoneDrawing requires both slots done when two were dealt", () => {
    const state = baseState({
      playerIds: ["p1"],
      drawings: { "p1:0": drawing({ done: true }), "p1:1": drawing({ done: false }) },
    });
    expect(isDoneDrawing(state, "p1")).toBe(false);
    state.drawings["p1:1"] = drawing({ done: true });
    expect(isDoneDrawing(state, "p1")).toBe(true);
  });

  it("isDoneDrawing is false when a slot has no drawing at all", () => {
    const state = baseState({ playerIds: ["p1"] });
    expect(isDoneDrawing(state, "p1")).toBe(false);
  });
});

describe("ballot building", () => {
  const artistDrawing = drawing({ artistId: "artist" });

  it("truthEntry and titleEntriesOf skip the artist", () => {
    expect(truthEntry(artistDrawing)).toEqual({ text: artistDrawing.prompt, authorId: null, isTruth: true });
    const state = baseState({
      playerIds: ["artist", "p1", "p2"],
      titles: { p1: "a dog", artist: "should never appear" },
    });
    expect(titleEntriesOf(state, "artist")).toEqual([{ text: "a dog", authorId: "p1", isTruth: false }]);
  });

  it("tops up to MIN_OPTIONS with house titles, skipping a collision", () => {
    const entries = [truthEntry(artistDrawing)];
    const topped = topUpWithHouseTitles(entries, artistDrawing.houseTitles);
    expect(topped.length).toBe(MIN_OPTIONS);
    expect(topped.filter((e) => e.isHouse).length).toBe(MIN_OPTIONS - 1);
  });

  it("skips a house title that collides (normalized) with an existing option", () => {
    const entries = [truthEntry(artistDrawing), { text: "A Dog On A Scooter", authorId: "p1", isTruth: false }];
    const topped = topUpWithHouseTitles(entries, artistDrawing.houseTitles);
    // 4 house titles offered, one collides, so exactly 2 house titles are added to reach MIN_OPTIONS.
    expect(topped.length).toBe(MIN_OPTIONS);
    expect(topped.filter((e) => e.isHouse).length).toBe(2);
  });

  it("skips house titles that match the truth, a player's title, or another house title across Hebrew's ה", () => {
    const hebrewDrawing = drawing({
      artistId: "artist",
      prompt: "דוד שמש על הגג",
      houseTitles: ["הדוד שמש על הגג", "הכלב", "החתול", "חתול", "סוס", "פרה"],
    });
    const entries = [truthEntry(hebrewDrawing), { text: "כלב", authorId: "p1", isTruth: false }];
    const topped = topUpWithHouseTitles(entries, hebrewDrawing.houseTitles);
    expect(topped.map((e) => e.text)).toEqual(["דוד שמש על הגג", "כלב", "החתול", "סוס"]);
  });

  it("skips a bare Hebrew house title when a player wrote it with ה, and keeps distinct house titles", () => {
    const hebrewDrawing = drawing({
      artistId: "artist",
      prompt: "פיל על חבל",
      houseTitles: ["כלב", "כלב על חוף", "כלב על גוף", "סוס"],
    });
    const entries = [truthEntry(hebrewDrawing), { text: "הכלב", authorId: "p1", isTruth: false }];
    const topped = topUpWithHouseTitles(entries, hebrewDrawing.houseTitles);
    expect(topped.map((e) => e.text)).toEqual(["פיל על חבל", "הכלב", "כלב על חוף", "כלב על גוף"]);
  });

  it("does not treat distinct emoji-only player titles as colliding with emoji house titles", () => {
    const entries = [truthEntry(artistDrawing), { text: "🐸", authorId: "p1", isTruth: false }];
    const topped = topUpWithHouseTitles(entries, ["🐸", "🦄", "a dog on a scooter"]);
    expect(topped.map((e) => e.text)).toEqual([artistDrawing.prompt, "🐸", "🦄", "a dog on a scooter"]);
  });

  it("3 players, both titlers submitted: 2 player titles + 1 house title", () => {
    const entries = [truthEntry(artistDrawing), { text: "t1", authorId: "p1", isTruth: false }, { text: "t2", authorId: "p2", isTruth: false }];
    const topped = topUpWithHouseTitles(entries, artistDrawing.houseTitles);
    expect(topped.length).toBe(4);
    expect(topped.filter((e) => e.isHouse).length).toBe(1);
  });

  it("3 players, one submitted: 1 player title + 2 house titles", () => {
    const entries = [truthEntry(artistDrawing), { text: "t1", authorId: "p1", isTruth: false }];
    const topped = topUpWithHouseTitles(entries, artistDrawing.houseTitles);
    expect(topped.length).toBe(4);
    expect(topped.filter((e) => e.isHouse).length).toBe(2);
  });

  it("3 players, neither submitted: 3 house titles", () => {
    const entries = [truthEntry(artistDrawing)];
    const topped = topUpWithHouseTitles(entries, artistDrawing.houseTitles);
    expect(topped.length).toBe(4);
    expect(topped.filter((e) => e.isHouse).length).toBe(3);
  });
});

describe("computeReveal and pointsFor", () => {
  const options: DoodleOption[] = [
    { id: "o1", text: "a cat riding a skateboard", authorId: null, isTruth: true },
    { id: "o2", text: "a dog", authorId: "forger", isTruth: false },
    { id: "o3", text: "a duck", authorId: null, isTruth: false, isHouse: true },
  ];

  it("pays the voter 1000 and the artist 500 per finder", () => {
    const votes = { voter1: "o1", voter2: "o2" };
    const reveal = computeReveal({
      drawing: drawing({ artistId: "artist" }),
      drawingId: "artist:0",
      options,
      votes,
      playerIds: ["artist", "voter1", "voter2", "forger"],
    });
    expect(reveal.foundByIds).toEqual(["voter1"]);
    expect(reveal.artistPoints).toBe(POINTS_PER_FOUND);
    const points = pointsFor(reveal, ["artist", "voter1", "voter2", "forger"]);
    expect(points.voter1).toBe(POINTS_TRUTH);
    expect(points.artist).toBe(POINTS_PER_FOUND);
    expect(points.forger).toBe(POINTS_PER_FOOL);
  });

  it("pays the artist nothing when nobody finds the truth — not a penalty, just 0", () => {
    const votes = { voter1: "o2", voter2: "o3" };
    const reveal = computeReveal({
      drawing: drawing({ artistId: "artist" }),
      drawingId: "artist:0",
      options,
      votes,
      playerIds: ["artist", "voter1", "voter2", "forger"],
    });
    expect(reveal.foundByIds).toEqual([]);
    expect(reveal.artistPoints).toBe(0);
    const points = pointsFor(reveal, ["artist", "voter1", "voter2", "forger"]);
    expect(points.artist).toBe(0);
    expect(points.forger).toBe(POINTS_PER_FOOL);
  });

  it("a house title pays nobody, even when it fools someone", () => {
    const votes = { voter1: "o3" };
    const reveal = computeReveal({
      drawing: drawing({ artistId: "artist" }),
      drawingId: "artist:0",
      options,
      votes,
      playerIds: ["artist", "voter1", "forger"],
    });
    const houseTitle = reveal.titles.find((t) => t.optionId === "o3");
    expect(houseTitle?.authorId).toBeNull();
    expect(houseTitle?.fooledIds).toEqual(["voter1"]);
    const points = pointsFor(reveal, ["artist", "voter1", "forger"]);
    expect(points.artist).toBe(0);
    expect(points.voter1).toBe(0);
  });

  it("a fake title with nobody fooled is not told in the reveal story", () => {
    const votes = {};
    const reveal = computeReveal({
      drawing: drawing({ artistId: "artist" }),
      drawingId: "artist:0",
      options,
      votes,
      playerIds: ["artist", "forger"],
    });
    expect(reveal.titles.some((t) => t.optionId === "o3")).toBe(false);
    // The authored one is always told, even with zero fools, so its author's 0 is legible.
    expect(reveal.titles.some((t) => t.optionId === "o2")).toBe(true);
  });

  it("pointsFor never adds a credit for an id that has no score entry (already-kicked player)", () => {
    const reveal = {
      artistId: "ghost-artist",
      drawingId: "d",
      doodle: emptyDoodle(),
      truthOptionId: "o1",
      prompt: "x",
      foundByIds: ["ghost-voter"],
      titles: [{ optionId: "o2", text: "lie", authorId: "ghost-author", fooledIds: [], points: 500 }],
      artistPoints: 500,
    };
    expect(pointsFor(reveal, ["real1"])).toEqual({ real1: 0 });
  });
});

describe("addPoints", () => {
  it("adds gained points, ignoring an id not already in scores", () => {
    expect(addPoints({ p1: 100 }, { p1: 50, ghost: 999 })).toEqual({ p1: 150 });
  });
});

describe("galleryEntries", () => {
  it("marks a shown drawing with its found count and a never-shown one as unshown", () => {
    const state = baseState({
      phase: "gallery",
      playerIds: ["p1"],
      drawings: { "p1:0": drawing(), "p1:1": drawing() },
      drawOrder: ["p1:0", "p1:1"],
      shownCount: 1,
      plannedRounds: 1,
      finished: true,
      history: [{ drawingId: "p1:0", artistId: "p1", foundByIds: ["p1"], titles: [] }],
    });
    const entries = galleryEntries(state);
    expect(entries.find((e) => e.drawingId === "p1:0")).toMatchObject({ shown: true, foundByCount: 1 });
    expect(entries.find((e) => e.drawingId === "p1:1")).toMatchObject({ shown: false, foundByCount: null });
  });
});
