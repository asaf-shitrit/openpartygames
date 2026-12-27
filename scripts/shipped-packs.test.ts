// One evening in one room: every game the Worker serves, one after another, on the packs we ship, in
// each language. The safety suite plays each game alone on made-up packs, so this is what notices a
// pack no game can play, a game with nothing to play in Hebrew, and a game that leaves the room in a
// state the next one trips over. The room is restored between games, as a deploy would.
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GAMES } from "../apps/worker/src/games";
import type { ContentLanguage, PlayerId } from "../packages/protocol/src/index";
import { createRng, createRoom, mergeContent, restoreRoom, type AnyGame, type GameContent, type PackMeta, type RoomCore } from "../packages/sdk/src/index";
import { startIdOf } from "../packages/sdk/src/testing";
import { loadPacks } from "./pack-rules.mjs";

const HOST_TOKEN = "host-secret";
/** Far past the longest game: Sketch Phone at eight players takes about 300. */
const MAX_MOVES = 3000;

interface ShippedPack {
  meta: PackMeta;
  content: GameContent;
}

const PACKS: ShippedPack[] = loadPacks(fileURLToPath(new URL("..", import.meta.url))).map(({ pack }) => {
  const { id, name, kind, rating, language, items } = pack;
  return { meta: { id, name, kind, rating, language, itemCount: items.length }, content: { kind, items } };
});

/** What the Worker loads for a start: the packs the room asked for, merged. */
function contentOf(kind: GameContent["kind"], packIds: readonly string[]): GameContent {
  return mergeContent(kind, PACKS.filter(({ meta }) => packIds.includes(meta.id)).map(({ content }) => content));
}

class Evening {
  private room: RoomCore;
  private now = 0;
  private tokens = 0;
  private readonly bots = createRng(7);

  constructor(contentLanguage: ContentLanguage, players: number) {
    const newToken = () => `t${(this.tokens += 1)}`;
    this.room = createRoom({ code: "BCDF", hostToken: HOST_TOKEN, games: GAMES, seed: 21, now: 0, newToken, contentLanguage });
    this.room.handle({ kind: "host" }, { t: "host-hello", hostToken: HOST_TOKEN }, 0);
    this.room.setPackCatalog(PACKS.map(({ meta }) => meta), 0);
    for (let seat = 1; seat <= players; seat += 1) this.room.handle({ kind: "anonymous" }, { t: "join", name: `Player${seat}` }, 0);
  }

  get view() {
    return this.room.hostView(this.now);
  }

  crowns(): number {
    return this.view.players.reduce((sum, player) => sum + player.crowns, 0);
  }

  /** Restores the room, then has the VIP pick this game and start it. Returns the refusals, if any. */
  start(game: AnyGame): string[] {
    this.room = restoreRoom(this.room.snapshot(), GAMES, () => `t${(this.tokens += 1)}`);
    const vip = { kind: "player", playerId: this.view.vipId ?? "" } as const;
    this.room.handle(vip, { t: "pick-game", gameId: game.id }, this.now);
    const { reply, effects } = this.room.handle(vip, { t: "start-game" }, this.now);
    const refused = reply.flatMap((message) => (message.t === "error" ? [message.code] : []));
    if (refused.length > 0) return refused;
    const packIds = effects.flatMap((effect) => (effect.type === "load-content" ? effect.packIds : []));
    const begun = this.room.beginGame(contentOf(game.contentKind, packIds), this.now, startIdOf(effects));
    return begun.effects.flatMap((effect) => (effect.type === "notify-error" ? [effect.code] : []));
  }

  private botActs(game: AnyGame, playerId: PlayerId): boolean {
    const action = game.bot(this.room.playerView(playerId, this.now).game?.view, this.bots);
    return action !== null && this.room.handle({ kind: "player", playerId }, { t: "game-action", action }, this.now).changed;
  }

  /** Plays the running game to its end with its own bots. */
  play(game: AnyGame): void {
    for (let moves = 0; moves < MAX_MOVES && this.view.phase === "in-game"; moves += 1) {
      if (this.room.playerIds().some((playerId) => this.botActs(game, playerId))) continue;
      this.now = this.room.nextDeadline() ?? this.now;
      this.room.tick(this.now);
    }
  }
}

describe.each(["en", "he"] as const)("an evening on the shipped packs, in %s", (language) => {
  it.each([
    ["three players, in the order of GAMES", 3, GAMES],
    ["a full room, the other way round", 8, GAMES.toReversed()],
  ])("%s", (_name, players, games) => {
    const evening = new Evening(language, players);
    for (const game of games) {
      const crowns = evening.crowns();
      expect({ game: game.id, refused: evening.start(game) }).toEqual({ game: game.id, refused: [] });
      expect(evening.view.game).toMatchObject({ id: game.id, view: { totals: Object.fromEntries(evening.view.players.map(({ id }) => [id, 0])) } });
      evening.play(game);
      expect(evening.view).toMatchObject({ phase: "lobby", lastResult: { gameId: game.id, completed: true } });
      expect(evening.crowns()).toBe(crowns + (evening.view.lastResult?.winnerIds.length ?? 0));
    }
  });
});
