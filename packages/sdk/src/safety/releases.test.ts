// Rooms an older release saved, opened by a newer one. The pick game stays as it is here, and what is
// changed is the save: to the code, a room from before a rename and one from after it differ just so.
import { describe, expect, it } from "vitest";
import { pickSafety } from "../fixtures/pick-game";
import { changedFields, keptRoomsSchema, openKept, roomsToKeep, type KeptRoom } from "./index";

const SAFETY = pickSafety();
const ROOMS = roomsToKeep(SAFETY);
const PICKING = '"pick", with a TV';
const REVEALING = '"reveal", on phones only, a player gone';

function roomAt(label: string): KeptRoom {
  const room = ROOMS.find((each) => each.label === label);
  if (room === undefined) throw new Error(`no room "${label}" among ${ROOMS.map((each) => each.label).join("; ")}`);
  return room;
}

/** The room as a release that wrote it differently would have saved it. */
function rewritten(label: string, change: (saved: ReturnType<typeof JSON.parse>) => void): KeptRoom {
  const room = roomAt(label);
  const saved = JSON.parse(room.data);
  change(saved);
  return { ...room, data: JSON.stringify(saved) };
}

describe("roomsToKeep", () => {
  it("keeps the lobby, a start, the results, and every phase with each set of fields it can have", () => {
    // The VIP's scribble is the one field that is not always there.
    expect(new Set(ROOMS.map(({ label }) => label))).toEqual(new Set([
      "the lobby",
      "a game starting",
      '"pick" without ink, with a TV',
      PICKING,
      '"reveal" without ink, with a TV',
      '"reveal", with a TV',
      '"pick" without ink, on phones only, a player gone',
      '"pick", on phones only, a player gone',
      '"reveal" without ink, on phones only, a player gone',
      REVEALING,
      "the results",
    ]));
  });

  it("saves the same rooms every time", () => {
    expect(roomsToKeep(pickSafety())).toEqual(ROOMS);
  });

  it("drops the player it says is gone, in a room with no TV where the game allows one", () => {
    const { players, sharedScreen } = JSON.parse(roomAt(REVEALING).data);
    expect([players.filter((player: { connected: boolean }) => !player.connected).length, sharedScreen]).toEqual([1, false]);
    const tvOnly = roomsToKeep({ ...SAFETY, game: { ...SAFETY.game, noTv: false } });
    expect(tvOnly.map(({ data }) => JSON.parse(data).sharedScreen)).not.toContain(false);
  });

  it("keeps what there is of a game that gets stuck", () => {
    const labels = roomsToKeep(pickSafety("has a reveal without a clock")).map(({ label }) => label);
    expect(labels).toContain('"reveal", with a TV');
  });
});

describe("openKept", () => {
  it("plays on from every room it saved, after a trip through a file", () => {
    const read = keptRoomsSchema.parse(JSON.parse(JSON.stringify(ROOMS)));
    expect(read.flatMap((room) => openKept(SAFETY, room))).toEqual([]);
  });

  it("takes a field the code no longer reads, and does without one it treats as optional", () => {
    const room = rewritten(PICKING, (saved) => {
      saved.game.state.retired = 1;
      delete saved.game.state.ink;
      delete saved.game.timerStartedAt;
    });
    expect(openKept(SAFETY, room)).toEqual([]);
  });

  const BROKEN: ReadonlyArray<[what: string, room: KeptRoom, says: string]> = [
    ["calls a field something else", rewritten(PICKING, ({ game: { state } }) => { state.guesses = state.picks; delete state.picks; }), "it throws TypeError"],
    ["lacks a field the rules need", rewritten(REVEALING, ({ game: { state } }) => { delete state.round; }), "it throws Error: rng.pick"],
    ["lacks a field a screen needs", rewritten(REVEALING, ({ game: { state } }) => { delete state.words[state.round].right; }), "the TV cannot draw the game: `answer`"],
    ["is in a phase that is gone", rewritten(PICKING, ({ game: { state } }) => { state.phase = "warm-up"; }), "the TV cannot draw the game: `phase`"],
    ["has no clock the code can read", rewritten(REVEALING, ({ game: { state } }) => { state.deadline = null; }), 'the game gets stuck in "reveal"'],
    ["keeps its scores elsewhere", rewritten(REVEALING, ({ game: { state } }) => { for (const id of Object.keys(state.scores)) state.scores[id] = 7; }), "Bot1's score was"],
    ["keeps its crowns elsewhere", rewritten("the results", ({ players }) => { for (const player of players) player.crowns = 9; }), "crowns was"],
    ["keeps its results elsewhere", rewritten("the results", (saved) => { saved.lastResult = null; }), "score was"],
    ["keeps the VIP's choices elsewhere", rewritten(REVEALING, (saved) => { delete saved.options; }), 'the length was "quick" and is now "standard"'],
    ["lacks something every screen shows", rewritten("the lobby", ({ players }) => { delete players[0].waitingForNextGame; }), "the TV is sent no `waitingForNextGame`"],
    ["keeps its tokens elsewhere", rewritten("the lobby", ({ players }) => { players[1].token = "another"; }), "comes back to a different seat"],
    ["cannot go on with its start", rewritten("a game starting", ({ pending }) => { delete pending.startedAt; }), "the room did not ask for content"],
    ["cannot start a game", rewritten("the lobby", (saved) => { saved.hostConnected = false; saved.sharedScreen = true; }), "the shared screen was false and is now true"],
    ["has no packs left to play", rewritten("the lobby", (saved) => { delete saved.packEnabled; }), "the room would not start"],
  ];

  it.each(BROKEN)("says so when a room %s", (_what, room, says) => {
    expect(openKept(SAFETY, room).join("\n")).toContain(says);
  });

  it("notices a game that never gets to its end", () => {
    const { game } = SAFETY;
    const endless = { ...SAFETY, game: { ...game, isOver: () => false, onDeadline: (state: Parameters<typeof game.onDeadline>[0], ctx: Parameters<typeof game.onDeadline>[1]) => ({ ...game.onDeadline(state, ctx), deadline: ctx.now + 1000 }) } };
    expect(openKept(endless, roomAt(REVEALING))).toEqual(["the game never ends"]);
  });

  it("names a screen that breaks later on, and the move that broke it", () => {
    const { game } = SAFETY;
    const later = { ...SAFETY, game: { ...game, hostView: (state: Parameters<typeof game.hostView>[0], ctx: Parameters<typeof game.hostView>[1]) => ({ ...game.hostView(state, ctx), answer: state.phase === "reveal" ? Number.NaN : null }) } };
    expect(openKept(later, roomAt(PICKING)).join("\n")).toContain('after a move in "pick", the TV cannot draw the game: `answer`');
  });
});

describe("changedFields", () => {
  it("finds nothing between two saves alike, whatever the ids and the numbers in them", () => {
    const renumbered = ROOMS.map((room) => ({ ...room, data: room.data.replaceAll("tok-", "id-9") }));
    expect(changedFields(ROOMS, renumbered)).toEqual([]);
  });

  it("names a new field, one that is gone, another type and another keyword", () => {
    const changed = ROOMS.map((room) => {
      const saved = JSON.parse(room.data);
      if (saved.game === null) return room;
      const { round, ...state } = saved.game.state;
      saved.game.state = { ...state, lap: round, phase: "warm-up", over: "no" };
      return { ...room, data: JSON.stringify(saved) };
    });
    expect(new Set(changedFields(ROOMS, changed))).toEqual(new Set([
      'gone: room.game.state.over: boolean',
      'gone: room.game.state.phase: "pick"',
      'gone: room.game.state.phase: "reveal"',
      "gone: room.game.state.round: number",
      "new: room.game.state.lap: number",
      'new: room.game.state.over: "no"',
      'new: room.game.state.phase: "warm-up"',
    ]));
  });

  it("counts everything as new when nothing was kept yet", () => {
    expect(changedFields([], ROOMS)).toContain("new: room.game.state.picks: record");
  });
});
