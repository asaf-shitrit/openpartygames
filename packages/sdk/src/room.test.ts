// RoomCore rules tests. Every test drives the room through its public API only:
// handle() with a fake clock and a counter token generator, exactly like the Worker adapter.
import { describe, expect, it } from "vitest";
import type {
  Award,
  PlayerId,
  ServerMessage,
  RoomOptions as HouseRules,
} from "@opg/protocol";
import { LEFT_PLAYER_GRACE_MS } from "./grace";
import {
  graceTapRound,
  TAP_ROUND_MS,
  tapGame,
  tapGameDealing,
  tapGameGrace,
  tapGameNoTv,
  tapGamePlayersChanged,
  tapGameReacting,
} from "./fixtures/tap-game";
import { startIdOf } from "./testing";
import type {
  Caller,
  ContentKind,
  GameContent,
  PackMeta,
  RoomCommand,
  RoomCore,
  RoomEffect,
} from "./types";
import {
  createRoom,
  restoreRoom,
  sanitizeAwards,
  STALE_SEAT_MS,
  START_TIMEOUT_MS,
} from "./room";

const tapWithAwards = {
  ...tapGame,
  id: "tap-awards",
  awards: (state: { scores: Record<PlayerId, number> }): Award[] => {
    const top = Math.max(0, ...Object.values(state.scores));
    if (top <= 0) return [];
    const winners = Object.keys(state.scores).filter(
      (id) => state.scores[id] === top,
    );
    return [{ id: "high-scorer", playerIds: winners, value: top }];
  },
};

/** A game smaller than a full room. */
const FOUR_SEATS = { ...tapGame, maxPlayers: 4 };
const EIGHT_NAMES = ["Maya", "Leo", "Nia", "Omar", "Ava", "Ben", "Cleo", "Dov"];

const HOST_TOKEN = "host-secret";

const PACK_FAMILY: PackMeta = {
  id: "pack-family",
  name: "Family Pack",
  kind: "word-pairs",
  rating: "family",
  language: "en",
  itemCount: 4,
};
const PACK_TEEN: PackMeta = {
  id: "pack-teen",
  name: "Teen Pack",
  kind: "word-pairs",
  rating: "teen",
  language: "en",
  itemCount: 4,
};
const PACK_ADULT: PackMeta = {
  id: "pack-adult",
  name: "Adult Pack",
  kind: "word-pairs",
  rating: "adult",
  language: "en",
  itemCount: 4,
};
const PACK_FACTS: PackMeta = {
  id: "pack-facts",
  name: "Facts Pack",
  kind: "facts",
  rating: "family",
  language: "en",
  itemCount: 4,
};
const PACK_FAMILY_HE: PackMeta = {
  id: "pack-family-he",
  name: "Family Pack (Hebrew)",
  kind: "word-pairs",
  rating: "family",
  language: "he",
  itemCount: 4,
};

const CONTENT: GameContent = {
  kind: "word-pairs",
  items: [
    { crew: "giraffe", decoy: "zebra" },
    { crew: "moon", decoy: "sun" },
    { crew: "bread", decoy: "cake" },
    { crew: "river", decoy: "lake" },
  ],
};

/** Needs a word pair for every player, and cannot run on fewer. */
const ONE_PAIR_EACH = {
  ...tapGame,
  itemsNeeded: (players: number) => players,
  requiresAllItems: true,
};

const EMPTY_CONTENT: GameContent = { kind: "word-pairs", items: [] };

interface RoomOptions {
  code?: string;
  packs?: PackMeta[];
  seed?: number;
  game?: typeof tapGame;
  sharedScreen?: boolean;
  /**
   * Whether a host screen is open. Defaults to on in a shared-screen room, which cannot
   * start a game without one, and off in a room with no shared screen.
   */
  hostScreen?: boolean;
  contentLanguage?: "en" | "he";
}

interface Harness {
  room: RoomCore;
  host: Caller;
  now: () => number;
  setNow: (value: number) => void;
  advance: (ms: number) => number;
}

function at<T>(items: readonly T[], index: number): T {
  const value = items[index];
  if (value === undefined)
    throw new Error(`expected an item at index ${index}`);
  return value;
}

function makeRoom(options: RoomOptions = {}): Harness {
  let clock = 0;
  let seq = 0;
  const newToken = (): string => {
    seq++;
    return `t${seq}`;
  };
  const { code = "BCDF", game = tapGame, seed = 1, sharedScreen, contentLanguage, packs } = options;
  const room = createRoom({
    code,
    hostToken: HOST_TOKEN,
    games: [game],
    seed,
    now: clock,
    newToken,
    sharedScreen,
    contentLanguage,
  });
  if (packs) room.setPackCatalog(packs, clock);
  if (options.hostScreen ?? sharedScreen !== false) {
    room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, clock);
  }
  return {
    room,
    host: { kind: "host" },
    now: () => clock,
    setNow: (value: number) => {
      clock = value;
    },
    advance: (ms: number) => {
      clock += ms;
      return clock;
    },
  };
}

type PlayerWelcome = Extract<ServerMessage, { t: "welcome"; role: "player" }>;
type ErrorReply = Extract<ServerMessage, { t: "error" }>;

function welcomeOf(reply: readonly ServerMessage[]): PlayerWelcome {
  const found = reply.find(
    (m): m is PlayerWelcome => m.t === "welcome" && m.role === "player",
  );
  if (!found) throw new Error(`no player welcome in ${JSON.stringify(reply)}`);
  return found;
}

function errorsOf(reply: readonly ServerMessage[]): ErrorReply[] {
  return reply.filter((m): m is ErrorReply => m.t === "error");
}

function errorCode(reply: readonly ServerMessage[]): string | null {
  const first = errorsOf(reply)[0];
  return first ? first.code : null;
}

function hasLoadContent(effects: readonly { type: string }[]): boolean {
  return effects.some((e) => e.type === "load-content");
}

type NotifyError = Extract<RoomEffect, { type: "notify-error" }>;

function noticesOf(effects: readonly RoomEffect[]): NotifyError[] {
  return effects.filter((e): e is NotifyError => e.type === "notify-error");
}

function join(room: RoomCore, name: string, now: number): PlayerWelcome {
  return welcomeOf(
    room.handle({ kind: "anonymous" }, { t: "join", name }, now).reply,
  );
}

/** An anonymous join, as a fresh phone (or one holding a token) sends it. */
function joinAs(h: Harness, name: string, token?: string) {
  return h.room.handle({ kind: "anonymous" }, { t: "join", name, token }, h.now());
}

function joinMany(
  room: RoomCore,
  names: string[],
  now: number,
): PlayerWelcome[] {
  return names.map((name) => join(room, name, now));
}

function vip(_room: RoomCore, playerId: PlayerId): Caller {
  return { kind: "player", playerId };
}

function idsOf(players: readonly PlayerWelcome[]): PlayerId[] {
  return players.map((p) => p.playerId);
}

/** Rebuilds a room from its own snapshot, the way a restarted Durable Object would. */
function restoreStarting(h: Harness): RoomCore {
  return restoreRoom(h.room.snapshot(), [tapGame], () => "r1");
}

/** Pick the tap game as the VIP and kick off content loading. Leaves the room in "starting". */
function startTap(h: Harness, ids: PlayerId[], gameId = tapGame.id): void {
  h.room.handle(vip(h.room, at(ids, 0)), { t: "pick-game", gameId }, h.now());
  const { effects } = h.room.handle(vip(h.room, at(ids, 0)), { t: "start-game" }, h.now());
  h.room.beginGame(CONTENT, h.now(), startIdOf(effects));
}

describe("createRoom", () => {
  it("starts in the lobby on the join screen with the first game selected", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const view = h.room.hostView(0);
    expect(view.phase).toBe("lobby");
    expect(view.lobbyScreen).toBe("join");
    expect(view.locked).toBe(false);
    expect(view.selectedGameId).toBe(tapGame.id);
    expect(view.players).toEqual([]);
    expect(view.vipId).toBeNull();
    expect(view.lastResult).toBeNull();
    expect(view.game).toBeNull();
    expect(view.sharedScreen).toBe(true);
    expect(view.games[0]?.noTv).toBe(false);
  });
});

describe("host-hello", () => {
  it("welcomes the host when the token matches", () => {
    const h = makeRoom();
    const res = h.room.handle(
      h.host,
      { t: "host-hello", hostToken: HOST_TOKEN },
      0,
    );
    expect(res.reply).toEqual([{ t: "welcome", role: "host" }]);
  });

  it("rejects a wrong host token without changing the room", () => {
    const h = makeRoom();
    const res = h.room.handle(
      h.host,
      { t: "host-hello", hostToken: "nope" },
      0,
    );
    expect(errorCode(res.reply)).toBe("host-token-invalid");
    expect(res.changed).toBe(false);
  });
});

describe("join", () => {
  it("assigns an id and token", () => {
    const h = makeRoom();
    const w = join(h.room, "Maya", 0);
    expect(w.playerId).toBe("t1");
    expect(w.token).toBe("t2");
    expect(h.room.playerIds()).toEqual([w.playerId]);
  });

  it("answers a second join from an already-joined caller with its own seat, adding no player", () => {
    const h = makeRoom();
    const maya = join(h.room, "Maya", 0);
    const res = h.room.handle(
      vip(h.room, maya.playerId),
      { t: "join", name: "Ghost" },
      0,
    );
    expect(welcomeOf(res.reply)).toEqual(maya);
    expect(res.changed).toBe(false);
    expect(h.room.playerIds()).toEqual([maya.playerId]);
  });

  it("refuses a name that only differs from a seated one by invisible characters or Unicode form", () => {
    const h = makeRoom();
    join(h.room, "Dana", 0);
    join(h.room, "Zoë", 0);
    for (const lookalike of ["Dana\u200b", "D\u200ban\u200fa", "dana\ufeff", "Zoe\u0308"]) {
      const res = h.room.handle({ kind: "anonymous" }, { t: "join", name: lookalike }, 0);
      expect(errorCode(res.reply)).toBe("name-taken");
    }
    expect(h.room.playerIds()).toHaveLength(2);
  });

  it("rejoins by token keeping id and score", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const [maya, leo] = players;
    const leoId = leo ? leo.playerId : "";
    h.room.handle(
      vip(h.room, leoId),
      { t: "game-action", action: { type: "tap" } },
      0,
    );
    h.room.setConnected(leoId, false, 0);

    const res = h.room.handle(
      { kind: "anonymous" },
      { t: "join", name: "Ignored", token: leo ? leo.token : "" },
      0,
    );
    const w = welcomeOf(res.reply);
    expect(w.playerId).toBe(leoId);
    expect(w.token).toBe(leo?.token);
    expect(h.room.playerView(leoId, 0).players).toHaveLength(3);
    expect(h.room.playerView(leoId, 0).game?.view).toMatchObject({
      myScore: 100,
    });
    expect(maya).toBeDefined();
  });

  it("rejects an empty or overlong name", () => {
    const h = makeRoom();
    expect(
      errorCode(
        h.room.handle({ kind: "anonymous" }, { t: "join", name: "   " }, 0)
          .reply,
      ),
    ).toBe("name-invalid");
    expect(
      errorCode(
        h.room.handle(
          { kind: "anonymous" },
          { t: "join", name: "x".repeat(13) },
          0,
        ).reply,
      ),
    ).toBe("name-invalid");
  });

  it("rejects a name taken case-insensitively", () => {
    const h = makeRoom();
    join(h.room, "Maya", 0);
    const res = h.room.handle(
      { kind: "anonymous" },
      { t: "join", name: "  maya " },
      0,
    );
    expect(errorCode(res.reply)).toBe("name-taken");
    expect(h.room.playerIds()).toHaveLength(1);
  });

  it("fills the room at 8 players", () => {
    const h = makeRoom();
    joinMany(h.room, ["A", "B", "C", "D", "E", "F", "G", "H"], 0);
    const res = h.room.handle(
      { kind: "anonymous" },
      { t: "join", name: "Ninth" },
      0,
    );
    expect(errorCode(res.reply)).toBe("room-full");
    expect(h.room.playerIds()).toHaveLength(8);
  });

  it("rejects a join while locked", () => {
    const h = makeRoom();
    const first = join(h.room, "Maya", 0);
    h.room.handle(
      vip(h.room, first.playerId),
      { t: "set-locked", locked: true },
      0,
    );
    const res = h.room.handle(
      { kind: "anonymous" },
      { t: "join", name: "Late" },
      0,
    );
    expect(errorCode(res.reply)).toBe("room-locked");
  });

  it("gives the first free avatar and reports taken ones", () => {
    const h = makeRoom();
    join(h.room, "Maya", 0);
    const second = join(h.room, "Leo", 0);
    const view = h.room.hostView(0);
    expect(view.players[0]?.avatar).toBe("blob");
    expect(view.players[1]?.avatar).toBe("toast");

    const taken = h.room.handle(
      vip(h.room, second.playerId),
      { t: "set-avatar", avatar: "blob" },
      0,
    );
    expect(errorCode(taken.reply)).toBe("avatar-taken");

    const ok = h.room.handle(
      vip(h.room, second.playerId),
      { t: "set-avatar", avatar: "star" },
      0,
    );
    expect(errorCode(ok.reply)).toBeNull();
    expect(h.room.hostView(0).players[1]?.avatar).toBe("star");
  });

  it("rejects an avatar from someone who has not joined", () => {
    const h = makeRoom();
    const res = h.room.handle(
      { kind: "anonymous" },
      { t: "set-avatar", avatar: "star" },
      0,
    );
    expect(errorCode(res.reply)).toBe("not-joined");
  });
});

describe("reclaiming a seat by name", () => {
  it("hands a disconnected lobby seat to its name under a fresh token, keeping crowns and avatar", () => {
    const h = makeRoom();
    const ben = at(joinMany(h.room, ["Ava", "Ben", "Cleo"], 0), 1);
    const benId = ben.playerId;
    h.room.handle(vip(h.room, benId), { t: "set-avatar", avatar: "star" }, 0);
    h.room.setConnected(benId, false, 0);

    const res = joinAs(h, " ben ");
    const w = welcomeOf(res.reply);
    expect(w.playerId).toBe(benId);
    expect(w.token).not.toBe(ben.token);
    expect(res.changed).toBe(true);
    const seat = h.room.hostView(0).players.find((p) => p.id === benId);
    expect(seat).toMatchObject({ name: "Ben", avatar: "star", connected: true });
    expect(h.room.playerIds()).toHaveLength(3);
  });

  it("stops the old device's token from rejoining once the seat is reclaimed", () => {
    const h = makeRoom();
    const ben = at(joinMany(h.room, ["Ava", "Ben", "Cleo"], 0), 1);
    h.room.setConnected(ben.playerId, false, 0);
    joinAs(h, "Ben");

    const stale = joinAs(h, "Ben", ben.token);
    expect(errorCode(stale.reply)).toBe("name-taken");
    expect(h.room.playerIds()).toHaveLength(3);
  });

  it("never takes over a seat that is still connected", () => {
    const h = makeRoom();
    const ben = at(joinMany(h.room, ["Ava", "Ben", "Cleo"], 0), 1);
    const res = joinAs(h, "Ben");
    expect(errorCode(res.reply)).toBe("name-taken");
    expect(res.changed).toBe(false);
    // The seat's own phone still gets back in on its token.
    expect(joinAs(h, "Ben", ben.token).reply).toContainEqual(ben);
  });

  it("never takes over a seat dealt into the running game, whose view carries its secrets", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Ava", "Ben", "Cleo"], 0);
    startTap(h, idsOf(players));
    h.room.setConnected(at(players, 1).playerId, false, 0);
    expect(errorCode(joinAs(h, "Ben").reply)).toBe("name-taken");
  });

  it("never takes over a seat in a start that is still loading", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Ava", "Ben", "Cleo"], 0);
    h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    h.room.setConnected(at(players, 1).playerId, false, 0);
    expect(errorCode(joinAs(h, "Ben").reply)).toBe("name-taken");
  });

  it("hands back a seat that is sitting the running game out", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Ava", "Ben", "Cleo"], 0);
    startTap(h, idsOf(players));
    const late = join(h.room, "Dov", 0);
    h.room.setConnected(late.playerId, false, 0);

    const w = welcomeOf(joinAs(h, "Dov").reply);
    expect(w.playerId).toBe(late.playerId);
    expect(h.room.playerView(late.playerId, 0).game?.view).toBeNull();
  });

  it("keeps a locked room locked", () => {
    const h = makeRoom();
    const players = joinMany(h.room, ["Ava", "Ben", "Cleo"], 0);
    h.room.handle(vip(h.room, at(players, 0).playerId), { t: "set-locked", locked: true }, 0);
    h.room.setConnected(at(players, 1).playerId, false, 0);
    expect(errorCode(joinAs(h, "Ben").reply)).toBe("room-locked");
  });

  it("lets a player back into a full room after their phone died", () => {
    const h = makeRoom();
    const players = joinMany(h.room, ["A", "B", "C", "D", "E", "F", "G", "H"], 0);
    h.room.setConnected(at(players, 1).playerId, false, 0);
    expect(errorCode(joinAs(h, "B 2").reply)).toBe("room-full");
    expect(welcomeOf(joinAs(h, "B").reply).playerId).toBe(at(players, 1).playerId);
  });
});

describe("VIP", () => {
  it("is the first player to join and moves with the earliest connected player", () => {
    const h = makeRoom();
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    expect(h.room.hostView(0).vipId).toBe(at(players, 0).playerId);
  });

  it("keeps the VIP when they kick someone else", () => {
    const h = makeRoom();
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const [maya, leo, nia] = players;
    const res = h.room.handle(
      vip(h.room, maya ? maya.playerId : ""),
      {
        t: "kick",
        playerId: leo ? leo.playerId : "",
      },
      0,
    );
    expect(res.effects).toContainEqual({
      type: "disconnect-player",
      playerId: leo ? leo.playerId : "",
    });
    expect(h.room.hostView(0).vipId).toBe(maya?.playerId);
    expect(h.room.playerIds()).toEqual([maya?.playerId, nia?.playerId]);
  });

  it("names the connected players a running game may be waiting for", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const ids = idsOf(joinMany(h.room, ["Maya", "Leo", "Nia"], 0));
    expect(h.room.playingIds()).toEqual([]);

    startTap(h, ids);
    join(h.room, "Late", 0);
    expect(h.room.playingIds()).toEqual(ids);

    h.room.setConnected(at(ids, 1), false, 0);
    expect(h.room.playingIds()).toEqual([at(ids, 0), at(ids, 2)]);
  });

  it("hands the VIP to the earliest connected player only after 60s", () => {
    const h = makeRoom();
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const [maya, leo] = players;
    const mayaId = maya ? maya.playerId : "";
    h.room.setConnected(mayaId, false, 0);
    expect(h.room.nextDeadline()).toBe(60_000);

    h.room.tick(59_999);
    expect(h.room.hostView(59_999).vipId).toBe(mayaId);

    h.room.tick(60_000);
    expect(h.room.hostView(60_000).vipId).toBe(leo ? leo.playerId : "");
    expect(h.room.nextDeadline()).toBeNull();
  });

  it("gives the VIP back to the earliest connected player even if that player reconnected later", () => {
    const h = makeRoom();
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const [maya, leo] = players;
    h.room.setConnected(maya ? maya.playerId : "", false, 0);
    h.room.setConnected(maya ? maya.playerId : "", true, 10_000);
    h.room.tick(10_000);
    expect(h.room.hostView(10_000).vipId).toBe(maya?.playerId);
    expect(h.room.nextDeadline()).toBeNull();
    expect(leo).toBeDefined();
  });

  it("rejects every VIP-only message from a non-VIP", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const nonVip = vip(h.room, at(players, 1).playerId);
    const lobbyMessages: RoomCommand[] = [
      { t: "pick-game", gameId: tapGame.id },
      { t: "set-pack", packId: PACK_FAMILY.id, enabled: false },
      { t: "set-locked", locked: true },
      { t: "kick", playerId: at(players, 2).playerId },
      { t: "start-game" },
    ];
    for (const message of lobbyMessages) {
      expect(errorCode(h.room.handle(nonVip, message, 0).reply)).toBe(
        "not-vip",
      );
    }
    expect(h.room.hostView(0).locked).toBe(false);
    expect(h.room.playerIds()).toHaveLength(3);
  });

  it("rejects skip-phase and end-game from a non-VIP mid-game", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const nonVip = vip(h.room, at(players, 1).playerId);
    expect(errorCode(h.room.handle(nonVip, { t: "skip-phase" }, 0).reply)).toBe(
      "not-vip",
    );
    expect(errorCode(h.room.handle(nonVip, { t: "end-game" }, 0).reply)).toBe(
      "not-vip",
    );
    expect(h.room.hostView(0).phase).toBe("in-game");
  });
});

describe("picking a game and packs", () => {
  it("rejects an unknown game id", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const [first] = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, first ? first.playerId : ""),
      { t: "pick-game", gameId: "nope" },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
  });

  it("moves the lobby screen to pick when the VIP picks", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const first = join(h.room, "Maya", 0);
    expect(h.room.hostView(0).lobbyScreen).toBe("join");
    h.room.handle(
      vip(h.room, first.playerId),
      { t: "pick-game", gameId: tapGame.id },
      0,
    );
    expect(h.room.hostView(0).lobbyScreen).toBe("pick");
  });

  it("rejects a pack whose kind does not match the selected game", () => {
    const h = makeRoom({ packs: [PACK_FACTS] });
    const first = join(h.room, "Maya", 0);
    const res = h.room.handle(
      vip(h.room, first.playerId),
      { t: "set-pack", packId: PACK_FACTS.id, enabled: false },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
  });

  it("defaults family and teen packs on and adult packs off", () => {
    const h = makeRoom({ packs: [PACK_FAMILY, PACK_TEEN, PACK_ADULT] });
    const packs = h.room.hostView(0).packs;
    expect(packs.map((p) => [p.id, p.enabled])).toEqual([
      [PACK_FAMILY.id, true],
      [PACK_TEEN.id, true],
      [PACK_ADULT.id, false],
    ]);
  });

  it("keeps an explicit adult choice across a catalog refresh", () => {
    const h = makeRoom({ packs: [PACK_FAMILY, PACK_ADULT] });
    const first = join(h.room, "Maya", 0);
    h.room.handle(
      vip(h.room, first.playerId),
      { t: "set-pack", packId: PACK_ADULT.id, enabled: true },
      0,
    );
    h.room.setPackCatalog([PACK_FAMILY, PACK_ADULT], 0);
    const adult = h.room.hostView(0).packs.find((p) => p.id === PACK_ADULT.id);
    expect(adult?.enabled).toBe(true);
  });

  it("reports only packs that match the selected game's content kind", () => {
    const h = makeRoom({ packs: [PACK_FAMILY, PACK_FACTS] });
    expect(h.room.hostView(0).packs.map((p) => p.id)).toEqual([PACK_FAMILY.id]);
  });

  it("refuses to enable a pack outside the room's content language", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY, PACK_FAMILY_HE],
      contentLanguage: "he",
    });
    const players = joinMany(h.room, ["Maya", "Leo"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "set-pack", packId: PACK_FAMILY.id, enabled: true },
      0,
    );
    // The English pack is not in this room's catalog as far as every other path is concerned,
    // so accepting its id here would record a fact about the room nothing else agrees with.
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(h.room.hostView(0).packs.map((p) => p.id)).toEqual([
      PACK_FAMILY_HE.id,
    ]);
  });

  it("never shows a pack outside the room's content language", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY, PACK_FAMILY_HE],
      contentLanguage: "he",
    });
    expect(h.room.hostView(0).packs.map((p) => p.id)).toEqual([
      PACK_FAMILY_HE.id,
    ]);
  });
});

describe("start-game", () => {
  it("refuses to start below the game's minimum", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(errorCode(res.reply)).toBe("not-enough-players");
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it("refuses to start above the game's maximum", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: FOUR_SEATS });
    const players = joinMany(h.room, EIGHT_NAMES, 0);
    const res = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    expect(errorCode(res.reply)).toBe("too-many-players");
    expect(hasLoadContent(res.effects)).toBe(false);
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it("starts with exactly the game's maximum", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: FOUR_SEATS });
    startTap(h, idsOf(joinMany(h.room, EIGHT_NAMES.slice(0, 4), 0)));
    expect(h.room.hostView(0).phase).toBe("in-game");
  });

  it("counts a seat that only just dropped toward the maximum, and not one long gone", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: FOUR_SEATS });
    const players = joinMany(h.room, EIGHT_NAMES.slice(0, 5), 0);
    const first = vip(h.room, at(players, 0).playerId);
    h.room.setConnected(at(players, 4).playerId, false, 0);

    // They would still be dealt in, which would make five.
    const early = h.room.handle(first, { t: "start-game" }, STALE_SEAT_MS - 1);
    expect(errorCode(early.reply)).toBe("too-many-players");

    const later = h.room.handle(first, { t: "start-game" }, STALE_SEAT_MS);
    expect(hasLoadContent(later.effects)).toBe(true);
  });

  it("refuses to start with no enabled packs", () => {
    const h = makeRoom({ packs: [PACK_ADULT, PACK_FACTS] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(hasLoadContent(res.effects)).toBe(false);
  });

  it("starts and asks for the enabled pack ids of the right kind", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY, PACK_TEEN, PACK_ADULT, PACK_FACTS],
    });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(res.effects).toContainEqual({
      type: "load-content",
      kind: "word-pairs" satisfies ContentKind,
      packIds: [PACK_FAMILY.id, PACK_TEEN.id],
      startId: startIdOf(res.effects),
    });
    expect(h.room.hostView(0).phase).toBe("starting");
  });

  it("honors a pack the VIP turned off", () => {
    const h = makeRoom({ packs: [PACK_FAMILY, PACK_TEEN] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const first = vip(h.room, at(players, 0).playerId);
    h.room.handle(
      first,
      { t: "set-pack", packId: PACK_TEEN.id, enabled: false },
      0,
    );
    const res = h.room.handle(first, { t: "start-game" }, 0);
    expect(res.effects).toContainEqual({
      type: "load-content",
      kind: "word-pairs" satisfies ContentKind,
      packIds: [PACK_FAMILY.id],
      startId: startIdOf(res.effects),
    });
  });

  it("never falls back to a pack outside the room's content language", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY, PACK_FAMILY_HE],
      contentLanguage: "he",
    });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(res.effects).toContainEqual({
      type: "load-content",
      kind: "word-pairs" satisfies ContentKind,
      packIds: [PACK_FAMILY_HE.id],
      startId: startIdOf(res.effects),
    });
  });

  it("fails with no-language-packs when the room's language has no pack of this kind at all", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], contentLanguage: "he" });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(errorCode(res.reply)).toBe("no-language-packs");
    expect(hasLoadContent(res.effects)).toBe(false);
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it("still fails with invalid-action when the VIP turned off every pack in the room's language", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY_HE],
      contentLanguage: "he",
    });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const first = vip(h.room, at(players, 0).playerId);
    h.room.handle(
      first,
      { t: "set-pack", packId: PACK_FAMILY_HE.id, enabled: false },
      0,
    );
    const res = h.room.handle(first, { t: "start-game" }, 0);
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(hasLoadContent(res.effects)).toBe(false);
  });
});

describe("no-TV mode", () => {
  function roomWithBothGames(sharedScreen: boolean) {
    // tapGame (TV-only) is first, so picking the first game would land on a blocked one.
    return createRoom({
      code: "BCDF",
      hostToken: HOST_TOKEN,
      games: [tapGame, tapGameNoTv],
      seed: 1,
      now: 0,
      newToken: () => "t1",
      sharedScreen,
    });
  }

  it("opens a room with no shared screen on a game it can actually start", () => {
    const room = roomWithBothGames(false);
    expect(room.hostView(0).selectedGameId).toBe(tapGameNoTv.id);
  });

  it("opens a room with a shared screen on the first game, as before", () => {
    const room = roomWithBothGames(true);
    expect(room.hostView(0).selectedGameId).toBe(tapGame.id);
  });

  it("falls back to the first game when none supports playing without a screen", () => {
    const room = createRoom({
      code: "BCDF",
      hostToken: HOST_TOKEN,
      games: [tapGame],
      seed: 1,
      now: 0,
      newToken: () => "t1",
      sharedScreen: false,
    });
    expect(room.hostView(0).selectedGameId).toBe(tapGame.id);
  });

  it("refuses a game that has not opted in", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], sharedScreen: false });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(res.reply).toContainEqual({
      t: "error",
      code: "invalid-action",
      message: "This game plays on a shared screen.",
    });
    expect(hasLoadContent(res.effects)).toBe(false);
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it.each([true, false])("tells a player view whether there is a shared screen: %s", (sharedScreen) => {
    const seen: (boolean | undefined)[] = [];
    const game: typeof tapGameNoTv = {
      ...tapGameNoTv,
      playerView: (state, playerId, ctx) => {
        seen.push(ctx.sharedScreen);
        return tapGameNoTv.playerView(state, playerId, ctx);
      },
    };
    const h = makeRoom({ packs: [PACK_FAMILY], sharedScreen, game });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const start = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    h.room.beginGame(CONTENT, 0, startIdOf(start.effects));
    h.room.playerView(at(players, 0).playerId, 0);
    expect(seen).toEqual([sharedScreen]);
  });

  it("starts a game that opted in", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY],
      sharedScreen: false,
      game: tapGameNoTv,
    });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(hasLoadContent(res.effects)).toBe(true);
    expect(h.room.hostView(0).phase).toBe("starting");
  });

  it("allows a TV-only game in a shared-screen room", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(hasLoadContent(res.effects)).toBe(true);
  });
});

describe("sharedScreen", () => {
  it("defaults to a shared screen", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    expect(h.room.hostView(0).sharedScreen).toBe(true);
  });

  it("lets the VIP flip it in the lobby", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "set-shared-screen", sharedScreen: false },
      0,
    );
    expect(res.changed).toBe(true);
    expect(h.room.hostView(0).sharedScreen).toBe(false);
  });

  it("refuses a non-VIP", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 1).playerId),
      { t: "set-shared-screen", sharedScreen: false },
      0,
    );
    expect(errorCode(res.reply)).toBe("not-vip");
    expect(h.room.hostView(0).sharedScreen).toBe(true);
  });

  it("refuses to flip it once a game is running", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "set-shared-screen", sharedScreen: false },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(h.room.hostView(0).sharedScreen).toBe(true);
  });

  it("round-trips through a snapshot", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], sharedScreen: false });
    const restored = restoreRoom(h.room.snapshot(), [tapGame], () => "r1");
    expect(restored.hostView(0).sharedScreen).toBe(false);
  });

  it("restores true from a snapshot written before the field existed", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const data = JSON.parse(h.room.snapshot().data);
    delete data.sharedScreen;
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify(data) },
      [tapGame],
      () => "r1",
    );
    expect(restored.hostView(0).sharedScreen).toBe(true);
  });
});

describe("room options", () => {
  const DEFAULTS = { length: "standard", pace: "normal" };
  const RELAXED_QUICK = { length: "quick", pace: "relaxed" };

  /** A game that reports what it was handed, has a quick version, and a beat to wait for. */
  const optionsSeen: (HouseRules | undefined)[] = [];
  const optionedTap = {
    ...tapGame,
    id: "tap-options",
    minutes: 10,
    quickMinutes: (players: number) => (players < 4 ? 5 : null),
    itemsNeeded(_players: number, options?: HouseRules) {
      optionsSeen.push(options);
      return 1;
    },
    setup(ctx: Parameters<typeof tapGame.setup>[0]) {
      optionsSeen.push(ctx.options);
      return tapGame.setup(ctx);
    },
  };

  function seated(game: RoomOptions["game"] = tapGame) {
    const h = makeRoom({ packs: [PACK_FAMILY], game });
    const ids = idsOf(joinMany(h.room, ["Maya", "Leo", "Nia"], 0));
    const maya = vip(h.room, at(ids, 0));
    return { h, ids, maya };
  }

  it("starts standard and normal", () => {
    expect(makeRoom().room.hostView(0).options).toEqual(DEFAULTS);
  });

  it("lets the VIP change one without touching the other", () => {
    const { h, ids, maya } = seated();
    expect(h.room.handle(maya, { t: "set-room-options", length: "quick" }, 0).changed).toBe(true);
    expect(h.room.hostView(0).options).toEqual({ length: "quick", pace: "normal" });
    h.room.handle(maya, { t: "set-room-options", pace: "relaxed" }, 0);
    expect(h.room.playerView(at(ids, 1), 0).options).toEqual(RELAXED_QUICK);
    expect(h.room.hostView(0).lobbyScreen).toBe("pick");
  });

  it("changes nothing when the choice is the one already made", () => {
    const { h, maya } = seated();
    h.room.handle(maya, { t: "set-room-options", length: "quick" }, 0);
    expect(h.room.handle(maya, { t: "set-room-options", length: "quick" }, 0).changed).toBe(false);
  });

  it("refuses anyone but the VIP", () => {
    const { h, ids } = seated();
    const res = h.room.handle(vip(h.room, at(ids, 1)), { t: "set-room-options", length: "quick" }, 0);
    expect(errorCode(res.reply)).toBe("not-vip");
    expect(h.room.hostView(0).options).toEqual(DEFAULTS);
  });

  it("refuses to change under a running game", () => {
    const { h, ids, maya } = seated();
    startTap(h, ids);
    const res = h.room.handle(maya, { t: "set-room-options", pace: "relaxed" }, 0);
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(h.room.hostView(0).options).toEqual(DEFAULTS);
  });

  it("hands them to the deal and the game, and keeps them for the next one", () => {
    const { h, ids, maya } = seated(optionedTap);
    h.room.handle(maya, { t: "set-room-options", length: "quick", pace: "relaxed" }, 0);
    for (let game = 0; game < 2; game += 1) {
      optionsSeen.length = 0;
      startTap(h, ids, optionedTap.id);
      expect(optionsSeen).toEqual([RELAXED_QUICK, RELAXED_QUICK]);
      h.room.handle(maya, { t: "end-game" }, 0);
      expect(h.room.hostView(0).options).toEqual(RELAXED_QUICK);
    }
  });

  it("advertises the quick length only while quick is on and shortens this table's game", () => {
    const { h, maya } = seated(optionedTap);
    const shown = () => {
      const { minutes, hasQuick } = at(h.room.hostView(0).games, 0);
      return { minutes, hasQuick };
    };
    expect(shown()).toEqual({ minutes: 10, hasQuick: true });
    h.room.handle(maya, { t: "set-room-options", length: "quick" }, 0);
    expect(shown()).toEqual({ minutes: 5, hasQuick: true });
    join(h.room, "Ada", 0);
    expect(shown()).toEqual({ minutes: 10, hasQuick: false });
  });

  it("says a game without a quick version has none", () => {
    expect(at(makeRoom().room.hostView(0).games, 0).hasQuick).toBe(false);
  });

  it("round-trips through a snapshot", () => {
    const { h, maya } = seated();
    h.room.handle(maya, { t: "set-room-options", length: "quick", pace: "relaxed" }, 0);
    expect(restoreRoom(h.room.snapshot(), [tapGame], () => "r1").hostView(0).options).toEqual(RELAXED_QUICK);
  });

  it("loads the defaults from a snapshot written before they existed", () => {
    const { h } = seated();
    const data = JSON.parse(h.room.snapshot().data);
    delete data.options;
    const restored = restoreRoom({ version: 1, data: JSON.stringify(data) }, [tapGame], () => "r1");
    expect(restored.hostView(0).options).toEqual(DEFAULTS);
  });
});

describe("Next on a reveal", () => {
  /** Round 2 stands in for a reveal whose beat lands 3s in. */
  const revealingTap = {
    ...tapGame,
    nextAfterMs: (state: { round: number }) => (state.round === 2 ? 3000 : null),
  };

  function playing() {
    const h = makeRoom({ packs: [PACK_FAMILY], game: revealingTap });
    const ids = idsOf(joinMany(h.room, ["Maya", "Leo", "Nia"], 0));
    startTap(h, ids);
    const maya = vip(h.room, at(ids, 0));
    const round = () => h.room.hostView(0).game?.view;
    return { h, ids, maya, round };
  }

  it("says when the beat lands, and nothing in a phase without one", () => {
    const { h, maya } = playing();
    expect(h.room.hostView(0).game?.nextAt).toBeNull();
    h.room.handle(maya, { t: "skip-phase" }, 1000);
    expect(h.room.hostView(1000).game?.nextAt).toBe(4000);
  });

  it("advances once however often it is tapped", () => {
    const { h, maya, round } = playing();
    h.room.handle(maya, { t: "skip-phase" }, 1000);
    const next = { t: "skip-phase", phaseStartedAt: 1000 } as const;
    expect(h.room.handle(maya, next, 5000).changed).toBe(true);
    expect(round()).toMatchObject({ round: 3 });
    const again = h.room.handle(maya, next, 5001);
    expect(again.changed).toBe(false);
    expect(errorsOf(again.reply)).toEqual([]);
    expect(round()).toMatchObject({ round: 3 });
  });

  it("does nothing when the timer got there first", () => {
    const { h, maya, round } = playing();
    h.room.handle(maya, { t: "skip-phase" }, 1000);
    h.room.tick(11_000);
    expect(round()).toMatchObject({ round: 3 });
    h.room.handle(maya, { t: "skip-phase", phaseStartedAt: 1000 }, 11_001);
    expect(round()).toMatchObject({ round: 3 });
  });

  it("ignores a late skip-phase once player actions already ended that phase", () => {
    const { h, ids, maya, round } = playing();
    expect(h.room.hostView(0).game?.timerStartedAt).toBe(0);
    // Every player finishes round 1 at t=4000, moving the game into round 2.
    for (const id of ids) {
      h.room.handle(vip(h.room, id), { t: "game-action", action: { type: "tap" } }, 4000);
    }
    expect(round()).toMatchObject({ round: 2 });
    expect(h.room.hostView(4000).game?.timerStartedAt).toBe(4000);

    // A buffered skip tapped during round 1 arrives during round 2 and must not skip round 2.
    const late = h.room.handle(maya, { t: "skip-phase", phaseStartedAt: 0 }, 4500);
    expect(late.changed).toBe(false);
    expect(errorsOf(late.reply)).toEqual([]);
    expect(round()).toMatchObject({ round: 2 });
  });

  it("still honours a skip-phase with no phaseStartedAt from an older phone", () => {
    const { h, maya, round } = playing();
    const res = h.room.handle(maya, { t: "skip-phase" }, 1000);
    expect(res.changed).toBe(true);
    expect(errorsOf(res.reply)).toEqual([]);
    expect(round()).toMatchObject({ round: 2 });
  });

  it("refuses anyone but the VIP", () => {
    const { h, ids, round } = playing();
    const res = h.room.handle(vip(h.room, at(ids, 1)), { t: "skip-phase", phaseStartedAt: 0 }, 500);
    expect(errorCode(res.reply)).toBe("not-vip");
    expect(round()).toMatchObject({ round: 1 });
  });
});

describe("mid-game joiner who becomes VIP", () => {
  function waitingVipRoom() {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapGame });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const ids = idsOf(players);
    startTap(h, ids);

    // Omar joins mid-game and waits for the next one.
    const omarId = join(h.room, "Omar", 1000).playerId;

    // Everyone playing drops off; after the VIP grace window, Omar inherits the crown.
    for (const id of ids) h.room.setConnected(id, false, 2000);
    h.room.tick(2000 + 60_000);
    return { h, omarId };
  }

  it("accepts skip-phase and end-game from them without exposing game secrets", () => {
    const { h, omarId } = waitingVipRoom();
    const view = h.room.playerView(omarId, 62_000);
    const omarSummary = view.players.find((p) => p.id === omarId);
    expect(view.vipId).toBe(omarId);
    expect(omarSummary?.isVip).toBe(true);
    expect(omarSummary?.waitingForNextGame).toBe(true);
    // Mid-game joiners never receive a player view (and no stage outside reaction phases).
    expect(view.game?.view).toBeNull();
    expect(view.game?.stage).toBeNull();

    const startedAt = view.game?.timerStartedAt ?? undefined;
    expect(h.room.hostView(62_000).game?.view).toMatchObject({ round: 2 });
    const skip = h.room.handle(
      { kind: "player", playerId: omarId },
      { t: "skip-phase", phaseStartedAt: startedAt },
      62_500,
    );
    expect(skip.changed).toBe(true);
    expect(errorsOf(skip.reply)).toEqual([]);
    expect(h.room.hostView(62_500).game?.view).toMatchObject({ round: 3 });

    const end = h.room.handle({ kind: "player", playerId: omarId }, { t: "end-game" }, 63_000);
    expect(end.changed).toBe(true);
    expect(errorsOf(end.reply)).toEqual([]);
    expect(h.room.hostView(63_000).phase).toBe("lobby");
    expect(h.room.hostView(63_000).lastResult?.completed).toBe(false);
  });
});

describe("a shared screen that is not open", () => {
  const OPEN_IT_FIRST: ServerMessage = {
    t: "error",
    code: "invalid-action",
    message: "Open the shared screen first.",
  };

  it("refuses to start a game with no host screen connected", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], hostScreen: false });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    expect(res.reply).toContainEqual(OPEN_IT_FIRST);
    expect(hasLoadContent(res.effects)).toBe(false);
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it("refuses a game that opted into no-TV too, since its stage would go to the host screen", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapGameNoTv, hostScreen: false });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const res = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    expect(res.reply).toContainEqual(OPEN_IT_FIRST);
    expect(hasLoadContent(res.effects)).toBe(false);
  });

  it("refuses a phone-started room the VIP switched to a shared screen with nothing open", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], sharedScreen: false });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const vipCaller = vip(h.room, at(players, 0).playerId);
    h.room.handle(vipCaller, { t: "set-shared-screen", sharedScreen: true }, 0);
    const res = h.room.handle(vipCaller, { t: "start-game" }, 0);
    expect(res.reply).toContainEqual(OPEN_IT_FIRST);
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it("starts once the host screen connects", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], hostScreen: false });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    h.room.handle(h.host, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
    const res = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    expect(hasLoadContent(res.effects)).toBe(true);
  });

  it("tells every view whether a host screen is connected", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], hostScreen: false });
    const id = at(joinMany(h.room, ["Maya"], 0), 0).playerId;
    expect(h.room.playerView(id, 0).hostConnected).toBe(false);
    h.room.handle(h.host, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
    expect(h.room.playerView(id, 0).hostConnected).toBe(true);
    expect(h.room.hostView(0).hostConnected).toBe(true);
    h.room.setHostConnected(false, 0);
    expect(h.room.playerView(id, 0).hostConnected).toBe(false);
  });
});

describe("contentLanguage", () => {
  it("defaults to English", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    expect(h.room.hostView(0).contentLanguage).toBe("en");
  });

  it("is set at creation and never changes on its own", () => {
    const h = makeRoom({ packs: [PACK_FAMILY_HE], contentLanguage: "he" });
    expect(h.room.hostView(0).contentLanguage).toBe("he");
  });

  it("round-trips through a snapshot", () => {
    const h = makeRoom({ packs: [PACK_FAMILY_HE], contentLanguage: "he" });
    const restored = restoreRoom(h.room.snapshot(), [tapGame], () => "r1");
    expect(restored.hostView(0).contentLanguage).toBe("he");
  });

  it("restores English from a snapshot written before the field existed", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const data = JSON.parse(h.room.snapshot().data);
    delete data.contentLanguage;
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify(data) },
      [tapGame],
      () => "r1",
    );
    expect(restored.hostView(0).contentLanguage).toBe("en");
  });

  it("flags a game with no pack in the room's language, for a picker to grey out", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], contentLanguage: "he" });
    expect(h.room.hostView(0).games[0]?.hasContentInLanguage).toBe(false);
  });

  it("leaves a game with a pack in the room's language flagged as available", () => {
    const h = makeRoom({ packs: [PACK_FAMILY_HE], contentLanguage: "he" });
    expect(h.room.hostView(0).games[0]?.hasContentInLanguage).toBe(true);
  });
});

describe("stage", () => {
  it("is null for the host role, in either room mode", () => {
    for (const sharedScreen of [true, false]) {
      const h = makeRoom({
        packs: [PACK_FAMILY],
        sharedScreen,
        game: tapGameNoTv,
      });
      const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
      startTap(h, idsOf(players), tapGameNoTv.id);
      expect(h.room.hostView(0).game?.stage).toBeNull();
    }
  });

  it("is null for a player in a shared-screen room", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapGameNoTv });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players), tapGameNoTv.id);
    for (const id of idsOf(players)) {
      expect(h.room.playerView(id, 0).game?.stage).toBeNull();
    }
  });

  it("deep-equals the host view for a player in a no-TV room", () => {
    const h = makeRoom({
      packs: [PACK_FAMILY],
      sharedScreen: false,
      game: tapGameNoTv,
    });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players), tapGameNoTv.id);
    const hostView = h.room.hostView(0).game?.view;
    for (const id of idsOf(players)) {
      expect(h.room.playerView(id, 0).game?.stage).toEqual(hostView);
    }
  });
});

describe("content loading", () => {
  it("abandons a start when the content has no items", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const first = vip(h.room, at(players, 0).playerId);
    const start = h.room.handle(first, { t: "start-game" }, 0);
    expect(h.room.hostView(0).phase).toBe("starting");

    const res = h.room.beginGame(EMPTY_CONTENT, 0, startIdOf(start.effects));
    expect(h.room.hostView(0).phase).toBe("lobby");
    expect(res.changed).toBe(true);
    expect(noticesOf(res.effects)[0]?.code).toBe("start-failed");
  });

  it("refuses a game that needs every item when there are too few for this many players", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: ONE_PAIR_EACH });
    const players = joinMany(h.room, EIGHT_NAMES.slice(0, 5), 0);
    const first = vip(h.room, at(players, 0).playerId);
    const begin = () => {
      const { effects } = h.room.handle(first, { t: "start-game" }, 0);
      return h.room.beginGame(CONTENT, 0, startIdOf(effects));
    };

    const res = begin();
    expect(h.room.hostView(0)).toMatchObject({ phase: "lobby", lastResult: null });
    expect(noticesOf(res.effects)).toMatchObject([
      { code: "not-enough-prompts", playerIds: [at(players, 0).playerId] },
    ]);

    // Four pairs are enough for four.
    h.room.handle(first, { t: "kick", playerId: at(players, 4).playerId }, 0);
    begin();
    expect(h.room.hostView(0).phase).toBe("in-game");
  });

  it("plays a shorter game when the game can", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: { ...ONE_PAIR_EACH, requiresAllItems: false } });
    startTap(h, idsOf(joinMany(h.room, EIGHT_NAMES, 0)));
    expect(h.room.hostView(0).phase).toBe("in-game");
  });

  it("abortStart returns to the lobby", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const start = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    h.room.abortStart(0, startIdOf(start.effects));
    expect(h.room.hostView(0).phase).toBe("lobby");
    expect(h.room.nextDeadline()).toBeNull();
  });

  it("tells the VIP, and only the VIP, why everyone bounced back", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const start = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);

    const notices = noticesOf(h.room.abortStart(0, startIdOf(start.effects)).effects);

    expect(notices).toHaveLength(1);
    expect(notices[0]?.code).toBe("start-failed");
    expect(notices[0]?.playerIds).toEqual([at(players, 0).playerId]);
    expect(notices[0]?.message.length).toBeGreaterThan(0);
  });


  it("ignores content that mismatches the pending game's kind", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const start = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    const facts: GameContent = {
      kind: "facts",
      items: [
        {
          id: "f1",
          prompt: "The ____ is blue.",
          answer: "sky",
          alternates: [],
          decoys: [],
          source: { title: "Example", url: "https://example.com" },
        },
      ],
    };
    h.room.beginGame(facts, 0, startIdOf(start.effects));
    expect(h.room.hostView(0).phase).toBe("lobby");
  });
});

describe("a running game this build no longer has", () => {
  /** A room restored mid-game by a build with only `games` in it. */
  function restoredWith(games: (typeof tapGame)[]) {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    joinMany(h.room, ["Late"], 0);
    return { room: restoreRoom(h.room.snapshot(), games, () => "r1"), players };
  }

  it("goes to the results with nobody scored, crowned or left waiting", () => {
    const { room } = restoredWith([tapGameNoTv]);

    const res = room.resumeStart(5_000);

    const view = room.hostView(5_000);
    expect(res.changed).toBe(true);
    expect(res.effects).toEqual([]);
    expect(view.phase).toBe("lobby");
    expect(view.lobbyScreen).toBe("results");
    expect(view.lastResult).toEqual({
      gameId: tapGame.id,
      scores: {},
      winnerIds: [],
      completed: false,
      finishedAt: 5_000,
      awards: [],
      gameRemoved: true,
    });
    expect(view.players.map((p) => p.crowns)).toEqual([0, 0, 0, 0]);
    expect(view.players.some((p) => p.waitingForNextGame)).toBe(false);
    expect(view.selectedGameId).toBe(tapGameNoTv.id);
  });

  it("still says so after another restart", () => {
    const { room } = restoredWith([tapGameNoTv]);
    room.resumeStart(5_000);

    const again = restoreRoom(room.snapshot(), [tapGameNoTv], () => "r2");

    expect(again.resumeStart(6_000).changed).toBe(false);
    expect(again.hostView(6_000).lastResult?.gameRemoved).toBe(true);
  });

  it("can be reclaimed once everyone has left", () => {
    const { room } = restoredWith([tapGameNoTv]);
    room.resumeStart(5_000);
    room.setHostConnected(false, 5_000);
    for (const id of room.playerIds()) room.setConnected(id, false, 5_000);

    expect(room.isIdleSince(5_999, 1_000)).toBe(false);
    expect(room.isIdleSince(6_000, 1_000)).toBe(true);
  });

  it("is left alone when the build has it", () => {
    const { room } = restoredWith([tapGame]);

    expect(room.resumeStart(5_000).changed).toBe(false);
    expect(room.hostView(5_000).phase).toBe("in-game");
  });
});

/**
 * The window between "the VIP tapped Start" and "the content arrived" is the only time the
 * room accepts no commands at all, and the load that ends it lives outside the engine. These
 * cover what happens when it never ends: a deploy restarting the Durable Object, a load that
 * hangs, a snapshot written by a build that did not record when the start began.
 */
describe("a start that never finished", () => {
  interface Starting {
    h: Harness;
    ids: PlayerId[];
    vipId: PlayerId;
    startId: number;
  }

  /** Leaves the room in "starting" at t=0, with the content load still outstanding. */
  function startingRoom(): Starting {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const vipId = at(players, 0).playerId;
    const { effects } = h.room.handle(vip(h.room, vipId), { t: "start-game" }, 0);
    expect(h.room.hostView(0).phase).toBe("starting");
    return { h, ids: idsOf(players), vipId, startId: startIdOf(effects) };
  }

  it("goes back to the lobby when a kick during the load leaves too few players", () => {
    const { h, ids, vipId, startId } = startingRoom();
    h.room.handle(vip(h.room, vipId), { t: "kick", playerId: at(ids, 2) }, 0);
    const res = h.room.beginGame(CONTENT, 0, startId);
    const view = h.room.hostView(0);
    expect(view.phase).toBe("lobby");
    expect(view.game).toBeNull();
    expect(noticesOf(res.effects)[0]?.code).toBe("not-enough-players");
  });

  it("arms a deadline the alarm can fire on", () => {
    const { h } = startingRoom();
    expect(h.room.nextDeadline()).toBe(START_TIMEOUT_MS);
  });

  it("carries when the start began through a snapshot", () => {
    const { h } = startingRoom();
    const restored = restoreStarting(h);
    expect(restored.hostView(0).phase).toBe("starting");
    expect(restored.nextDeadline()).toBe(START_TIMEOUT_MS);
  });

  it("re-issues the content load for a room restored mid-start", () => {
    const { h, startId } = startingRoom();
    const restored = restoreStarting(h);

    const res = restored.resumeStart(1_000);

    expect(res.effects).toContainEqual({
      type: "load-content",
      kind: "word-pairs" satisfies ContentKind,
      packIds: [PACK_FAMILY.id],
      startId,
    });
    restored.beginGame(CONTENT, 1_000, startId);
    expect(restored.hostView(1_000).phase).toBe("in-game");
  });

  it("does nothing for a room that is not starting one", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    joinMany(h.room, ["Maya", "Leo", "Nia"], 0);

    const res = h.room.resumeStart(0);

    expect(res.effects).toEqual([]);
    expect(res.changed).toBe(false);
  });

  it("gives up rather than restart a load that is already out of time", () => {
    const { h, vipId } = startingRoom();
    const restored = restoreStarting(h);

    const res = restored.resumeStart(START_TIMEOUT_MS + 1);

    expect(hasLoadContent(res.effects)).toBe(false);
    expect(restored.hostView(0).phase).toBe("lobby");
    expect(noticesOf(res.effects)[0]).toMatchObject({
      code: "start-failed",
      playerIds: [vipId],
    });
  });

  it("gives up when the game the start named is gone", () => {
    const { h } = startingRoom();
    const restored = restoreRoom(h.room.snapshot(), [], () => "r1");

    restored.resumeStart(1_000);

    expect(restored.hostView(1_000).phase).toBe("lobby");
  });

  it("gives up when no pack is enabled any more", () => {
    const { h } = startingRoom();
    const restored = restoreStarting(h);
    restored.setPackCatalog([], 1_000);

    const res = restored.resumeStart(1_000);

    expect(hasLoadContent(res.effects)).toBe(false);
    expect(restored.hostView(1_000).phase).toBe("lobby");
  });

  it("says nothing when the restored room has no VIP left to tell", () => {
    const { h } = startingRoom();
    const data = JSON.parse(h.room.snapshot().data);
    data.vipId = null;
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify(data) },
      [tapGame],
      () => "r1",
    );

    const res = restored.resumeStart(START_TIMEOUT_MS + 1);

    expect(restored.hostView(0).phase).toBe("lobby");
    expect(noticesOf(res.effects)).toEqual([]);
  });

  it("treats a snapshot written before the start clock existed as overdue", () => {
    const { h } = startingRoom();
    const data = JSON.parse(h.room.snapshot().data);
    delete data.pending.startedAt;
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify(data) },
      [tapGame],
      () => "r1",
    );

    expect(restored.nextDeadline()).toBe(0);
    restored.resumeStart(1_000);
    expect(restored.hostView(1_000).phase).toBe("lobby");
  });

  it("leaves a start alone while it is still inside its window", () => {
    const { h } = startingRoom();
    h.room.tick(START_TIMEOUT_MS - 1);
    expect(h.room.hostView(START_TIMEOUT_MS - 1).phase).toBe("starting");
  });

  it("is returned to the lobby by the tick once the window expires", () => {
    const { h, vipId } = startingRoom();

    const res = h.room.tick(START_TIMEOUT_MS);

    expect(h.room.hostView(START_TIMEOUT_MS).phase).toBe("lobby");
    expect(res.changed).toBe(true);
    expect(noticesOf(res.effects)[0]).toMatchObject({
      code: "start-failed",
      playerIds: [vipId],
    });
    expect(h.room.nextDeadline()).toBeNull();
  });

  it("lets the VIP start again after a start expires", () => {
    const { h, vipId } = startingRoom();
    h.room.tick(START_TIMEOUT_MS);

    const res = h.room.handle(
      vip(h.room, vipId),
      { t: "start-game" },
      START_TIMEOUT_MS,
    );

    expect(hasLoadContent(res.effects)).toBe(true);
    expect(h.room.hostView(START_TIMEOUT_MS).phase).toBe("starting");
  });

  it("ignores what an expired start loaded once the VIP has started again", () => {
    const { h, vipId, startId } = startingRoom();
    h.room.tick(START_TIMEOUT_MS);
    const again = h.room.handle(vip(h.room, vipId), { t: "start-game" }, START_TIMEOUT_MS);
    const before = h.room.snapshot();

    const late = h.room.beginGame(CONTENT, START_TIMEOUT_MS, startId);
    const lateFailure = h.room.abortStart(START_TIMEOUT_MS, startId);

    for (const res of [late, lateFailure]) {
      expect(res).toEqual({ reply: [], effects: [], changed: false });
    }
    expect(h.room.snapshot()).toEqual(before);
    h.room.beginGame(CONTENT, START_TIMEOUT_MS, startIdOf(again.effects));
    expect(h.room.hostView(START_TIMEOUT_MS).phase).toBe("in-game");
  });

  it("never gives a start the number of one from before a restart", () => {
    const { h, vipId, startId } = startingRoom();
    const restored = restoreStarting(h);
    expect(startIdOf(restored.resumeStart(1_000).effects)).toBe(startId);

    restored.abortStart(1_000, startId);
    const again = restored.handle(vip(restored, vipId), { t: "start-game" }, 1_000);

    expect(startIdOf(again.effects)).not.toBe(startId);
  });

  it("goes back to the lobby when the restored game now seats fewer", () => {
    const { h, startId } = startingRoom();
    const smaller = { ...tapGame, minPlayers: 1, maxPlayers: 2 };
    const restored = restoreRoom(h.room.snapshot(), [smaller], () => "r1");

    const res = restored.beginGame(CONTENT, 1_000, startId);

    expect(restored.hostView(1_000).phase).toBe("lobby");
    expect(noticesOf(res.effects)[0]?.code).toBe("too-many-players");
  });

  it("is reclaimed by the idle sweep once nobody is left and the window has passed", () => {
    const { h, ids } = startingRoom();
    for (const id of ids) h.room.setConnected(id, false, 0);
    h.room.setHostConnected(false, 0);

    // Still inside the window: the start may yet land, so the room is not up for collection.
    expect(h.room.isIdleSince(START_TIMEOUT_MS - 1, 1)).toBe(false);
    expect(h.room.isIdleSince(START_TIMEOUT_MS, 1)).toBe(true);
  });
});

describe("game actions and phases", () => {
  it("starts the game with a fresh round deadline for every player", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const view = h.room.hostView(0);
    expect(view.phase).toBe("in-game");
    expect(view.game?.id).toBe(tapGame.id);
    expect(view.game?.deadline).toBe(10_000);
    for (const id of idsOf(players)) {
      expect(h.room.playerView(id, 0).game?.view).toMatchObject({
        round: 1,
        myScore: 0,
        over: false,
      });
    }
  });

  it("rejects a malformed game-action", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "game-action", action: { type: "nope" } },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
  });

  it("rejects a game-action from a player who is not in the game", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const late = join(h.room, "Late", 0);
    const res = h.room.handle(
      vip(h.room, late.playerId),
      { t: "game-action", action: { type: "tap" } },
      0,
    );
    expect(errorCode(res.reply)).toBe("invalid-action");
    expect(h.room.hostView(0).game?.view).toMatchObject({ tappedIds: [] });
  });

  it("skip-phase runs the phase deadline for the VIP", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "skip-phase" },
      0,
    );
    expect(res.changed).toBe(true);
    expect(h.room.hostView(0).game?.view).toMatchObject({ round: 2 });
    expect(h.room.nextDeadline()).toBe(10_000);
  });

  it("tick does nothing before the deadline and advances on it", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    expect(h.room.tick(9_999).changed).toBe(false);
    expect(h.room.hostView(9_999).game?.view).toMatchObject({ round: 1 });
    expect(h.room.tick(10_000).changed).toBe(true);
    expect(h.room.hostView(10_000).game?.view).toMatchObject({ round: 2 });
  });

  it("tick applies one deadline per call and finishes the game across ticks", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.tick(10_000);
    expect(h.room.hostView(10_000).game?.view).toMatchObject({ round: 2 });
    h.room.tick(20_000);
    expect(h.room.hostView(20_000).game?.view).toMatchObject({ round: 3 });
    h.room.tick(30_000);
    expect(h.room.hostView(30_000).phase).toBe("lobby");
    expect(h.room.hostView(30_000).lastResult?.winnerIds).toEqual([]);
  });
});

describe("ending a game", () => {
  it("end-game returns to the lobby with no crowns and completed false", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const first = at(players, 0).playerId;
    h.room.handle(
      vip(h.room, first),
      { t: "game-action", action: { type: "tap" } },
      0,
    );

    const res = h.room.handle(vip(h.room, first), { t: "end-game" }, 0);
    expect(res.effects).toContainEqual({
      type: "game-finished",
      gameId: tapGame.id,
      playerCount: 3,
      durationMs: 0,
      completed: false,
    });
    const view = h.room.hostView(0);
    expect(view.phase).toBe("lobby");
    expect(view.lobbyScreen).toBe("results");
    expect(view.lastResult?.winnerIds).toEqual([]);
    expect(view.lastResult?.scores[first]).toBe(100);
    expect(view.players.every((p) => p.crowns === 0)).toBe(true);
  });

  it("crowns the top scorer and clears waiting flags when a game completes", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const maya = at(players, 0).playerId;
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      0,
    );
    h.room.tick(10_000);
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      10_000,
    );
    h.room.tick(20_000);
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      20_000,
    );
    const res = h.room.tick(30_000);

    expect(res.effects).toContainEqual({
      type: "game-finished",
      gameId: tapGame.id,
      playerCount: 3,
      durationMs: 30_000,
      completed: true,
    });
    const view = h.room.hostView(30_000);
    expect(view.phase).toBe("lobby");
    expect(view.lobbyScreen).toBe("results");
    expect(view.lastResult).toEqual({
      gameId: tapGame.id,
      scores: {
        [maya]: 300,
        [at(players, 1).playerId]: 0,
        [at(players, 2).playerId]: 0,
      },
      winnerIds: [maya],
      completed: true,
      finishedAt: 30_000,
      awards: [],
    });
    expect(view.players.find((p) => p.id === maya)?.crowns).toBe(1);
    expect(
      view.players.find((p) => p.id === at(players, 1).playerId)?.crowns,
    ).toBe(0);
    expect(view.players.every((p) => !p.waitingForNextGame)).toBe(true);
  });

  it("awards no crowns when nobody scored", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.tick(10_000);
    h.room.tick(20_000);
    h.room.tick(30_000);
    const view = h.room.hostView(30_000);
    expect(view.lastResult?.winnerIds).toEqual([]);
    expect(view.players.every((p) => p.crowns === 0)).toBe(true);
  });
});

describe("waiting players", () => {
  it("marks a mid-game joiner as waiting and seats them next game", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));

    const late = join(h.room, "Late", 0);
    expect(
      h.room.hostView(0).players.find((p) => p.id === late.playerId)
        ?.waitingForNextGame,
    ).toBe(true);
    expect(h.room.playerView(late.playerId, 0).game?.view).toBeNull();

    h.room.tick(10_000);
    h.room.tick(20_000);
    h.room.tick(30_000);
    expect(
      h.room.hostView(30_000).players.find((p) => p.id === late.playerId)
        ?.waitingForNextGame,
    ).toBe(false);

    const first = vip(h.room, at(players, 0).playerId);
    const start = h.room.handle(first, { t: "start-game" }, 30_000);
    h.room.beginGame(CONTENT, 30_000, startIdOf(start.effects));
    expect(h.room.playerView(late.playerId, 30_000).game?.view).not.toBeNull();
    expect(h.room.hostView(30_000).game?.view).toMatchObject({ tappedIds: [] });
    expect(h.room.playerIds()).toHaveLength(4);
  });

  it("counts only connected non-waiting players toward the minimum", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    h.room.setConnected(at(players, 2).playerId, false, 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    // Three names are on the VIP's screen, so "find more players" would be a lie.
    expect(errorCode(res.reply)).toBe("players-away");
    expect(h.room.hostView(0).phase).toBe("lobby");
  });

  it("asks for more players only when the room really is short of them", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo"], 0);
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "start-game" },
      0,
    );
    expect(errorCode(res.reply)).toBe("not-enough-players");
  });

  it("does not deal a long-disconnected player into a new game", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Ava", "Ben", "Cleo", "Dov"], 0);
    const benId = at(players, 1).playerId;
    h.room.setConnected(benId, false, 0);
    h.setNow(STALE_SEAT_MS);

    startTap(h, idsOf(players));

    expect(h.room.hostView(h.now()).game?.id).toBe(tapGame.id);
    expect(h.room.hostView(h.now()).players.find((p) => p.id === benId)).toMatchObject({
      waitingForNextGame: true,
    });
    // Back mid-game, they wait it out rather than joining a game that never counted them.
    h.room.setConnected(benId, true, h.now());
    expect(h.room.playerView(benId, h.now()).game?.view).toBeNull();
  });

  it("still deals in a player who only just dropped", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Ava", "Ben", "Cleo", "Dov"], 0);
    const benId = at(players, 1).playerId;
    h.room.setConnected(benId, false, 0);
    h.setNow(STALE_SEAT_MS - 1);

    startTap(h, idsOf(players));

    h.room.setConnected(benId, true, h.now());
    expect(h.room.playerView(benId, h.now()).game?.view).not.toBeNull();
  });

  it("clears the waiting flag when an aborted start drops back to the lobby", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const start = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    const late = join(h.room, "Late", 0);
    expect(
      h.room.hostView(0).players.find((p) => p.id === late.playerId)
        ?.waitingForNextGame,
    ).toBe(true);

    h.room.abortStart(0, startIdOf(start.effects));

    // The game never began, so the lobby they land back in is one they can play from.
    expect(
      h.room.hostView(0).players.find((p) => p.id === late.playerId)
        ?.waitingForNextGame,
    ).toBe(false);
    const again = h.room.handle(vip(h.room, at(players, 0).playerId), { t: "start-game" }, 0);
    h.room.beginGame(CONTENT, 0, startIdOf(again.effects));
    expect(h.room.playerView(late.playerId, 0).game?.view).not.toBeNull();
  });
});

describe("kicking", () => {
  it("removes a kicked player's tap and keeps a healthy game running", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia", "Omar"], 0);
    startTap(h, idsOf(players));
    const maya = at(players, 0).playerId;
    const leo = at(players, 1).playerId;
    h.room.handle(
      vip(h.room, leo),
      { t: "game-action", action: { type: "tap" } },
      0,
    );

    const res = h.room.handle(
      vip(h.room, maya),
      { t: "kick", playerId: leo },
      0,
    );
    expect(res.effects).toContainEqual({
      type: "disconnect-player",
      playerId: leo,
    });
    expect(h.room.playerIds()).toHaveLength(3);
    expect(h.room.hostView(0).phase).toBe("in-game");
    expect(h.room.hostView(0).game?.view).toMatchObject({ tappedIds: [] });
  });

  it("ends the game when a kick drops below minPlayers", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const res = h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "kick", playerId: at(players, 1).playerId },
      0,
    );
    expect(res.effects).toContainEqual({
      type: "game-finished",
      gameId: tapGame.id,
      playerCount: 2,
      durationMs: 0,
      completed: false,
    });
    expect(h.room.hostView(0).phase).toBe("lobby");
    expect(h.room.hostView(0).lastResult?.winnerIds).toEqual([]);
  });

  it("rejects kicking yourself and unknown players", () => {
    const h = makeRoom();
    const first = join(h.room, "Maya", 0);
    expect(
      errorCode(
        h.room.handle(
          vip(h.room, first.playerId),
          { t: "kick", playerId: first.playerId },
          0,
        ).reply,
      ),
    ).toBe("invalid-action");
    expect(
      errorCode(
        h.room.handle(
          vip(h.room, first.playerId),
          { t: "kick", playerId: "ghost" },
          0,
        ).reply,
      ),
    ).toBe("invalid-action");
  });
});

describe("timerStartedAt", () => {
  it("anchors to the moment the game begins", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const game = h.room.hostView(0).game;
    expect(game?.deadline).toBe(10_000);
    expect(game?.timerStartedAt).toBe(0);
  });

  it("moves to the tick time when a deadline fires", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.tick(10_000);
    const game = h.room.hostView(10_000).game;
    expect(game?.deadline).toBe(20_000);
    expect(game?.timerStartedAt).toBe(10_000);
  });

  it("keeps the old anchor when an action leaves the deadline alone", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "game-action", action: { type: "tap" } },
      2_000,
    );
    const game = h.room.hostView(2_000).game;
    expect(game?.deadline).toBe(10_000);
    expect(game?.timerStartedAt).toBe(0);
  });

  it("re-anchors when an action ends the phase early", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    for (const player of players) {
      h.room.handle(
        vip(h.room, player.playerId),
        { t: "game-action", action: { type: "tap" } },
        2_000,
      );
    }
    const game = h.room.hostView(2_000).game;
    expect(game?.view).toMatchObject({ round: 2 });
    expect(game?.deadline).toBe(12_000);
    expect(game?.timerStartedAt).toBe(2_000);
  });

  it("re-anchors when the VIP skips the phase", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.handle(
      vip(h.room, at(players, 0).playerId),
      { t: "skip-phase" },
      3_000,
    );
    const game = h.room.hostView(3_000).game;
    expect(game?.deadline).toBe(13_000);
    expect(game?.timerStartedAt).toBe(3_000);
  });

  it("re-anchors when a kick changes the deadline", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia", "Omar"], 0);
    startTap(h, idsOf(players));
    const maya = at(players, 0).playerId;
    const leo = at(players, 1).playerId;
    h.room.handle(
      vip(h.room, leo),
      { t: "game-action", action: { type: "tap" } },
      4_000,
    );
    h.room.handle(vip(h.room, maya), { t: "kick", playerId: leo }, 4_000);
    const game = h.room.hostView(4_000).game;
    expect(game?.deadline).toBe(14_000);
    expect(game?.timerStartedAt).toBe(4_000);
  });

  it("restores a snapshot with no anchor and emits null", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    // Simulate an older snapshot that predates the anchor field.
    const data = JSON.parse(h.room.snapshot().data);
    if (data.game) delete data.game.timerStartedAt;
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify(data) },
      [tapGame],
      () => "r1",
    );
    const game = restored.hostView(0).game;
    expect(game?.deadline).toBe(10_000);
    expect(game?.timerStartedAt).toBeNull();
  });
});

describe("snapshot and restore", () => {
  it("round-trips through JSON with identical views and keeps playing", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], seed: 7 });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const maya = at(players, 0).playerId;
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      0,
    );

    const snapshot = h.room.snapshot();
    const clone = JSON.parse(JSON.stringify(snapshot));
    let seq = 100;
    const restored = restoreRoom(clone, [tapGame], () => {
      seq++;
      return `r${seq}`;
    });

    expect(restored.snapshot()).toEqual(snapshot);
    expect(restored.hostView(0)).toEqual(h.room.hostView(0));
    for (const id of idsOf(players)) {
      expect(restored.playerView(id, 0)).toEqual(h.room.playerView(id, 0));
    }

    restored.tick(10_000);
    expect(restored.hostView(10_000).game?.view).toMatchObject({ round: 2 });
    expect(h.room.tick(10_000).changed).toBe(true);
    expect(restored.hostView(10_000)).toEqual(h.room.hostView(10_000));
  });

  it("rejects an unknown snapshot version", () => {
    expect(() =>
      restoreRoom(JSON.parse('{"version":2}'), [tapGame], () => "x"),
    ).toThrow(/version/);
  });
});

describe("privacy", () => {
  it("never puts a token in any view", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    const tokens = players.map((p) => p.token);
    const json = JSON.stringify([
      h.room.hostView(0),
      ...idsOf(players).map((id) => h.room.playerView(id, 0)),
    ]);
    for (const token of tokens) expect(json).not.toContain(token);
    expect(json).not.toContain(HOST_TOKEN);
    expect(tokens.every((t) => t.startsWith("t"))).toBe(true);
  });
});

describe("idleAt", () => {
  it("counts from when the last screen left, and is null while one is here", () => {
    const h = makeRoom();
    const { playerId } = join(h.room, "Maya", 0);
    expect(h.room.idleAt(1_000)).toBeNull();
    h.room.setHostConnected(false, 100);
    h.room.setConnected(playerId, false, 200);
    expect(h.room.idleAt(1_000)).toBe(1_200);
  });
});

describe("isIdleSince", () => {
  it("is idle only after a quiet empty lobby", () => {
    const h = makeRoom({ hostScreen: false });
    expect(h.room.isIdleSince(0, 1_000)).toBe(false);
    expect(h.room.isIdleSince(1_000, 1_000)).toBe(true);

    h.room.handle(h.host, { t: "host-hello", hostToken: HOST_TOKEN }, 1_000);
    expect(h.room.isIdleSince(2_000, 1_000)).toBe(false);

    h.room.setHostConnected(false, 2_000);
    expect(h.room.isIdleSince(3_000, 1_000)).toBe(true);
  });

  it("is never idle while a game is running", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    for (const id of idsOf(players)) h.room.setConnected(id, false, 0);
    h.room.setHostConnected(false, 0);
    expect(h.room.isIdleSince(0, 1)).toBe(false);
    h.room.tick(10_000);
    h.room.tick(20_000);
    h.room.tick(30_000);
    expect(h.room.isIdleSince(30_000, 1)).toBe(true);
  });
});

describe("awards", () => {
  it("sanitizeAwards filters unknown players, drops empty awards and caps at MAX_AWARDS", () => {
    const awards: Award[] = [
      { id: "a", playerIds: ["p1", "ghost"], value: 1 },
      { id: "b", playerIds: ["ghost"], value: 2 },
      { id: "c", playerIds: ["p2"], value: 3 },
      { id: "d", playerIds: ["p1"], value: 4 },
      { id: "e", playerIds: ["p2"], value: 5 },
    ];
    const kept = sanitizeAwards(awards, ["p1", "p2"]);
    expect(kept).toEqual([
      { id: "a", playerIds: ["p1"], value: 1 },
      { id: "c", playerIds: ["p2"], value: 3 },
      { id: "d", playerIds: ["p1"], value: 4 },
    ]);
  });

  it("stores awards and finishedAt when a game completes", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapWithAwards });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players), tapWithAwards.id);
    const maya = at(players, 0).playerId;
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      0,
    );
    h.room.tick(10_000);
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      10_000,
    );
    h.room.tick(20_000);
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      20_000,
    );
    h.room.tick(30_000);
    const view = h.room.hostView(30_000);
    expect(view.lastResult?.completed).toBe(true);
    expect(view.lastResult?.finishedAt).toBe(30_000);
    expect(view.lastResult?.awards).toEqual([
      { id: "high-scorer", playerIds: [maya], value: 300 },
    ]);
  });

  it("end-game stores completed false and no awards", () => {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapWithAwards });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players), tapWithAwards.id);
    const maya = at(players, 0).playerId;
    h.room.handle(
      vip(h.room, maya),
      { t: "game-action", action: { type: "tap" } },
      0,
    );
    h.room.handle(vip(h.room, maya), { t: "end-game" }, 0);
    const view = h.room.hostView(0);
    expect(view.lastResult?.completed).toBe(false);
    expect(view.lastResult?.awards).toEqual([]);
  });

  it("stores no awards for a game without an awards hook", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.tick(10_000);
    h.room.tick(20_000);
    h.room.tick(30_000);
    expect(h.room.hostView(30_000).lastResult?.awards).toEqual([]);
  });

  it("defaults completed, finishedAt and awards when restoring an old snapshot's lastResult", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    startTap(h, idsOf(players));
    h.room.tick(10_000);
    h.room.tick(20_000);
    h.room.tick(30_000);
    const data = JSON.parse(h.room.snapshot().data);
    data.lastResult = {
      gameId: data.lastResult.gameId,
      scores: data.lastResult.scores,
      winnerIds: data.lastResult.winnerIds,
    };
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify(data) },
      [tapGame],
      () => "r1",
    );
    const lastResult = restored.hostView(30_000).lastResult;
    expect(lastResult?.completed).toBe(false);
    expect(lastResult?.finishedAt).toBe(0);
    expect(lastResult?.awards).toEqual([]);
  });
});

describe("persisted presence", () => {
  it("reports a change when the host connects or disconnects", () => {
    const h = makeRoom({ hostScreen: false });
    expect(h.room.setHostConnected(true, 0).changed).toBe(true);
    expect(h.room.setHostConnected(true, 0).changed).toBe(false);
    expect(h.room.setHostConnected(false, 0).changed).toBe(true);
    expect(h.room.setHostConnected(false, 0).changed).toBe(false);
  });

  it("starts the idle clock as a change, so the snapshot records it", () => {
    const h = makeRoom({ hostScreen: false });
    const players = joinMany(h.room, ["Maya"], 0);
    const id = at(idsOf(players), 0);

    expect(h.room.setConnected(id, false, 0).changed).toBe(true);
    const stored: { emptySince: number | null } = JSON.parse(
      h.room.snapshot().data,
    );
    expect(stored.emptySince).toBe(0);
    // Nothing moved the second time, so the hub has nothing to write.
    expect(h.room.setConnected(id, false, 0).changed).toBe(false);
  });
});

describe("onPlayersChanged", () => {
  it("gives the running game a chance to react to a connection flip", () => {
    const h = makeRoom({ game: tapGamePlayersChanged, packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const ids = idsOf(players);
    startTap(h, ids, tapGamePlayersChanged.id);
    h.room.handle(vip(h.room, at(ids, 0)), { t: "game-action", action: { type: "tap" } }, 0);
    expect(h.room.hostView(0).game?.view).toMatchObject({
      tappedIds: [at(ids, 0)],
    });

    const res = h.room.setConnected(at(ids, 0), false, 0);
    expect(res.changed).toBe(true);
    expect(h.room.hostView(0).game?.view).toMatchObject({ tappedIds: [] });
  });

  it("is a no-op, with no snapshot write, when the hook returns the same state", () => {
    const h = makeRoom({ game: tapGamePlayersChanged, packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const ids = idsOf(players);
    startTap(h, ids, tapGamePlayersChanged.id);
    const before = h.room.snapshot().data;

    // Nobody tapped yet, so untapping a disconnected player changes nothing.
    const res = h.room.setConnected(at(ids, 1), false, 0);
    expect(res.changed).toBe(true); // presence itself is still a change
    expect(h.room.snapshot().data).not.toBe(before);
    expect(JSON.parse(h.room.snapshot().data).game.state).toEqual(
      JSON.parse(before).game.state,
    );
  });

  it("leaves a game with no hook completely unaffected", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    const players = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    const ids = idsOf(players);
    startTap(h, ids);
    h.room.handle(vip(h.room, at(ids, 0)), { t: "game-action", action: { type: "tap" } }, 0);
    const before = h.room.hostView(0).game?.view;

    h.room.setConnected(at(ids, 0), false, 0);
    expect(h.room.hostView(0).game?.view).toEqual(before);
  });
});

describe("the phase timer when a dropped player comes back", () => {
  /** Maya and Leo have tapped, so the round waits for Nia alone. */
  function waitingForNia() {
    let told = 0;
    const game: typeof tapGameGrace = {
      ...tapGameGrace,
      onPlayersChanged(state, ctx) {
        told++;
        return graceTapRound(state, ctx);
      },
    };
    const h = makeRoom({ game, packs: [PACK_FAMILY] });
    const [maya, leo, nia] = joinMany(h.room, ["Maya", "Leo", "Nia"], 0);
    if (!maya || !leo || !nia) throw new Error("expected three players");
    startTap(h, [maya.playerId], tapGameGrace.id);
    for (const { playerId } of [maya, leo]) {
      h.room.handle(vip(h.room, playerId), { t: "game-action", action: { type: "tap" } }, 0);
    }
    return {
      h,
      timesTold: () => told,
      maya,
      nia,
      drop: () => h.room.setConnected(nia.playerId, false, h.now()),
      comeBack: () => joinAs(h, "Nia", nia.token),
      deadline: () => h.room.hostView(h.now()).game?.deadline,
      round: () => h.room.hostView(h.now()).game?.view,
    };
  }

  it("gives the original deadline back to a player who rejoins by token", () => {
    const { h, drop, comeBack, deadline } = waitingForNia();
    drop();
    expect(deadline()).toBe(LEFT_PLAYER_GRACE_MS);

    h.advance(1000);
    expect(comeBack().changed).toBe(true);
    expect(deadline()).toBe(TAP_ROUND_MS);
    expect(h.room.nextDeadline()).toBe(TAP_ROUND_MS);
  });

  it("gives the timer bar back as they left it, not full again", () => {
    const { h, drop, comeBack } = waitingForNia();
    const startedAt = () => h.room.hostView(h.now()).game?.timerStartedAt;
    for (let times = 0; times < 2; times++) {
      h.advance(500);
      drop();
      expect(startedAt()).toBe(h.now());
      h.advance(500);
      comeBack();
      expect(startedAt()).toBe(0);
    }
  });

  it("tells the game about one return once, however many sockets it takes", () => {
    const { h, timesTold, nia, drop, comeBack } = waitingForNia();
    drop();
    expect(timesTold()).toBe(1);

    comeBack();
    expect(timesTold()).toBe(2);

    expect(comeBack().changed).toBe(false);
    expect(h.room.setConnected(nia.playerId, true, h.now()).changed).toBe(false);
    expect(timesTold()).toBe(2);
  });

  it("keeps the short timer when someone who never left opens a second tab", () => {
    const { h, maya, drop, deadline } = waitingForNia();
    drop();
    h.advance(1000);
    joinAs(h, "Maya", maya.token);
    expect(deadline()).toBe(LEFT_PLAYER_GRACE_MS);
  });

  it("never runs past the original deadline, however often the player drops", () => {
    const { h, drop, comeBack, deadline } = waitingForNia();
    for (let i = 0; i < 5; i++) {
      drop();
      h.advance(500);
      comeBack();
      expect(deadline()).toBe(TAP_ROUND_MS);
      h.advance(500);
    }
  });

  it("changes nothing in the next phase when the player returns after theirs ended", () => {
    const { h, drop, comeBack, deadline, round } = waitingForNia();
    drop();
    h.setNow(LEFT_PLAYER_GRACE_MS);
    h.room.tick(h.now());
    const next = { deadline: deadline(), round: round() };
    expect(next).toMatchObject({ deadline: LEFT_PLAYER_GRACE_MS + TAP_ROUND_MS, round: { round: 2 } });

    h.advance(500);
    comeBack();
    expect({ deadline: deadline(), round: round() }).toEqual(next);
  });

  it("does not reopen a phase whose time ran out before the alarm closed it", () => {
    const { h, drop, comeBack, deadline, round } = waitingForNia();
    drop();
    h.setNow(LEFT_PLAYER_GRACE_MS);
    comeBack();
    expect(deadline()).toBe(LEFT_PLAYER_GRACE_MS);

    h.room.tick(h.now());
    expect(round()).toMatchObject({ round: 2 });
  });

  it("leaves the timer alone when a seat outside the game is reclaimed by name", () => {
    const { h, drop, deadline } = waitingForNia();
    const late = join(h.room, "Omer", 0);
    drop();
    h.room.setConnected(late.playerId, false, 0);
    h.advance(1000);
    expect(welcomeOf(joinAs(h, "Omer").reply).playerId).toBe(late.playerId);
    expect(deadline()).toBe(LEFT_PLAYER_GRACE_MS);
  });
});

describe("restore boundaries", () => {
  it("fills a lastResult that is missing the fields older snapshots never wrote", () => {
    const restored = restoreRoom(
      { version: 1, data: JSON.stringify({ lastResult: { gameId: "tap" } }) },
      [tapGame],
      () => "r1",
    );

    expect(restored.hostView(0).lastResult).toEqual({
      gameId: "tap",
      scores: {},
      winnerIds: [],
      completed: false,
      finishedAt: 0,
      awards: [],
    });
  });

  it("restarts blank instead of throwing on a corrupted snapshot", () => {
    const restored = restoreRoom(
      { version: 1, data: "{" },
      [tapGame],
      () => "r1",
    );
    expect(restored.hostView(0).lastResult).toBeNull();
  });
});

/** The words the running game dealt, off the persisted state. */
function dealtIn(room: RoomCore): string[] {
  return JSON.parse(room.snapshot().data).game.state.dealt;
}

function usedIn(room: RoomCore): Record<string, string[]> {
  return JSON.parse(room.snapshot().data).usedItemIds;
}

describe("prompts already played in the room", () => {
  function openRoom() {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapGameDealing });
    const ids = idsOf(joinMany(h.room, ["Maya", "Leo", "Nia"], 0));
    return { ...h, ids, vip: vip(h.room, at(ids, 0)) };
  }

  /** Ends whatever is running and plays the next game, as the VIP would. */
  function playNext(room: RoomCore, leader: Caller, content: GameContent = CONTENT): string[] {
    room.handle(leader, { t: "end-game" }, 0);
    const start = room.handle(leader, { t: "start-game" }, 0);
    room.beginGame(content, 0, startIdOf(start.effects));
    return dealtIn(room);
  }

  it("deals nothing twice until the pack runs out, then starts the list over", () => {
    const { room, vip: leader } = openRoom();
    const first = playNext(room, leader);
    const second = playNext(room, leader);
    expect(new Set([...first, ...second])).toEqual(new Set(["bread", "giraffe", "moon", "river"]));
    expect(usedIn(room)).toEqual({ "word-pairs": [...first, ...second] });

    const third = playNext(room, leader);
    expect(third).toHaveLength(2);
    expect(usedIn(room)).toEqual({ "word-pairs": third });

    // The new list works like the first one did.
    expect(playNext(room, leader).filter((id) => third.includes(id))).toEqual([]);
  });

  it("deals the last unplayed item and tops up with a played one", () => {
    const { room, vip: leader } = openRoom();
    const content: GameContent = { kind: "word-pairs", items: CONTENT.items.slice(0, 3) };
    const first = playNext(room, leader, content);
    const second = playNext(room, leader, content);
    expect(second).toHaveLength(2);
    expect(new Set([...first, ...second]).size).toBe(3);
    expect(usedIn(room)).toEqual({ "word-pairs": second });
  });

  it("remembers a pack's played items while the VIP has another pack on", () => {
    const { room, vip: leader } = openRoom();
    const other: GameContent = {
      kind: "word-pairs",
      items: [{ crew: "fork", decoy: "spoon" }, { crew: "piano", decoy: "organ" }],
    };
    const first = playNext(room, leader);
    expect(new Set(playNext(room, leader, other))).toEqual(new Set(["fork", "piano"]));
    expect(playNext(room, leader).filter((id) => first.includes(id))).toEqual([]);
  });

  it("records nothing for a start that fails", () => {
    const { room, vip: leader } = openRoom();
    const start = room.handle(leader, { t: "start-game" }, 0);
    room.beginGame(EMPTY_CONTENT, 0, startIdOf(start.effects));
    expect(room.hostView(0).phase).toBe("lobby");
    const again = room.handle(leader, { t: "start-game" }, 0);
    room.abortStart(0, startIdOf(again.effects));
    expect(usedIn(room)).toEqual({});
  });

  it("records nothing for a game that does not report what it dealt", () => {
    const h = makeRoom({ packs: [PACK_FAMILY] });
    startTap(h, idsOf(joinMany(h.room, ["Maya", "Leo", "Nia"], 0)));
    expect(usedIn(h.room)).toEqual({});
  });

  it("keeps the list through a restart", () => {
    const { room, vip: leader } = openRoom();
    const first = playNext(room, leader);
    const restored = restoreRoom(room.snapshot(), [tapGameDealing], () => "r1");
    expect(restored.snapshot()).toEqual(room.snapshot());
    expect(playNext(restored, leader).filter((id) => first.includes(id))).toEqual([]);
  });

  it("restores a running game saved before the list existed, and starts one from its next game", () => {
    const { room, vip: leader } = openRoom();
    playNext(room, leader);
    const { usedItemIds: _dropped, ...legacy } = JSON.parse(room.snapshot().data);
    const restored = restoreRoom({ version: 1, data: JSON.stringify(legacy) }, [tapGameDealing], () => "r1");
    expect(restored.hostView(0)).toEqual(room.hostView(0));
    expect(usedIn(restored)).toEqual({});
    const next = playNext(restored, leader);
    expect(usedIn(restored)).toEqual({ "word-pairs": next });
  });

  it("never puts the list, or an id in it, in any view", () => {
    const { room, ids, vip: leader } = openRoom();
    playNext(room, leader);
    const dealt = playNext(room, leader);
    const inGame = [room.hostView(0), ...ids.map((id) => room.playerView(id, 0))];
    room.handle(leader, { t: "end-game" }, 0);
    const inLobby = [room.hostView(0), ...ids.map((id) => room.playerView(id, 0))];
    const json = JSON.stringify([inGame, inLobby]);
    expect(json).not.toContain("usedItemIds");
    for (const id of dealt) expect(json).not.toContain(id);
  });
});

/** Lets the round's deadline pass, which moves the tap game to the next one. */
function toReactRound(h: Harness): void {
  h.setNow(h.room.nextDeadline() ?? 0);
  h.room.tick(h.now());
}

describe("reactions", () => {
  /** A running game with `late` in the room but not in the game. */
  function reactingGame(options: RoomOptions = {}) {
    const h = makeRoom({ packs: [PACK_FAMILY], game: tapGameReacting, ...options });
    const ids = idsOf(joinMany(h.room, ["Maya", "Leo", "Nia"], 0));
    startTap(h, ids);
    const late = join(h.room, "Zed", 0).playerId;
    return { h, ids, late, everyone: [...ids, late] };
  }

  it("are open to everyone in the room, only while the game says so", () => {
    const { h, everyone } = reactingGame();
    expect(everyone.map((id) => h.room.canReact(id))).toEqual([false, false, false, false]);
    expect(h.room.hostView(0).game?.canReact).toBe(false);
    toReactRound(h);
    expect(everyone.map((id) => h.room.canReact(id))).toEqual([true, true, true, true]);
    expect(h.room.hostView(h.now()).game?.canReact).toBe(true);
    toReactRound(h);
    expect(everyone.some((id) => h.room.canReact(id))).toBe(false);
  });

  it("are closed to someone who is not in the room, and once the game is over", () => {
    const { h, ids } = reactingGame();
    toReactRound(h);
    expect(h.room.canReact("nobody")).toBe(false);
    h.room.handle(vip(h.room, at(ids, 0)), { t: "end-game" }, h.now());
    expect(h.room.canReact(at(ids, 0))).toBe(false);
  });

  it("are closed in a game that never asked for them", () => {
    const { h, ids } = reactingGame({ game: tapGame });
    toReactRound(h);
    expect(h.room.canReact(at(ids, 0))).toBe(false);
  });

  it("go to the host, and to phones only when there is no shared screen", () => {
    const shared = reactingGame();
    const alone = reactingGame({ sharedScreen: false });
    const drawn = ({ h, everyone }: typeof shared) => everyone.map((id) => h.room.drawsStage(vip(h.room, id)));
    expect(shared.h.room.drawsStage(shared.h.host)).toBe(true);
    expect(drawn(shared)).toEqual([false, false, false, false]);
    expect(drawn(alone)).toEqual([true, true, true, true]);
    expect(alone.h.room.drawsStage({ kind: "anonymous" })).toBe(false);
    expect(alone.h.room.drawsStage(vip(alone.h.room, "nobody"))).toBe(false);
  });

  it("carry on in a room restored from a save made before they existed", () => {
    // The save holds nothing about reactions, so one made by the game without the hook is one
    // from before it. The restored room reads the rule off the game's own state.
    const { h, late } = reactingGame({ game: tapGame });
    toReactRound(h);
    const restored = restoreRoom(h.room.snapshot(), [tapGameReacting], () => "r1");
    expect(restored.canReact(late)).toBe(true);
    expect(restored.playerView(late, h.now()).game?.stage).toEqual(restored.hostView(h.now()).game?.view);
  });

  it("give someone waiting the public stage while they are open, and nothing otherwise", () => {
    const { h, late } = reactingGame();
    expect(h.room.playerView(late, 0).game).toMatchObject({ view: null, stage: null });
    toReactRound(h);
    const game = h.room.playerView(late, h.now()).game;
    expect(game?.view).toBeNull();
    expect(game?.stage).toEqual(h.room.hostView(h.now()).game?.view);
  });
});
