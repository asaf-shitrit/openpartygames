// A deploy restarts every room, and each comes back from what the release before it saved. This opens
// rooms that older releases saved, for every game and phase, and plays them on with today's code. A
// failure here is a game that would break in somebody's living room when this goes live.
//
// The files are in apps/worker/saved-rooms, and `pnpm saved-rooms` looks after them. How to change
// what a game saves: "Changing what a room saves" in CONTRIBUTING.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SAFETY } from "../apps/worker/src/fixtures/safety-entries";
import { changedFields, keptRoomsSchema, openKept, roomsToKeep, type KeptRoom } from "../packages/sdk/src/safety/index";
import { SAVED_ROOMS } from "./saved-rooms.mjs";

const FOLDER = fileURLToPath(new URL(`../${SAVED_ROOMS}`, import.meta.url));

interface SavedSet {
  number: number;
  rooms: KeptRoom[];
}

/** The sets of rooms kept of a game, oldest first. */
function setsOf(gameId: string): SavedSet[] {
  const folder = path.join(FOLDER, gameId);
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .map((name) => ({ number: Number.parseInt(name, 10), rooms: keptRoomsSchema.parse(JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"))) }))
    .toSorted((a, b) => a.number - b.number);
}

/** One room to a line, so a file stays small and a diff says which rooms are new. */
function write(gameId: string, { number, rooms }: SavedSet): void {
  fs.mkdirSync(path.join(FOLDER, gameId), { recursive: true });
  fs.writeFileSync(path.join(FOLDER, gameId, `${number}.json`), `[\n${rooms.map((room) => JSON.stringify(room)).join(",\n")}\n]\n`);
}

describe.each(SAFETY.map((safety) => [safety.game.id, safety] as const))("%s", (gameId, safety) => {
  const today = roomsToKeep(safety);
  const newest = setsOf(gameId).at(-1);
  // Set by `pnpm saved-rooms`. It only ever adds a file: the older ones are the test.
  if (process.env.OPG_SAVE_ROOMS === "1" && changedFields(newest?.rooms ?? [], today).length > 0) {
    write(gameId, { number: (newest?.number ?? 0) + 1, rooms: today });
  }
  const sets = setsOf(gameId);

  it("has kept rooms like the ones it saves today", () => {
    expect(changedFields(sets.at(-1)?.rooms ?? [], today), "what a room saves has changed: run `pnpm saved-rooms`").toEqual([]);
  });

  it("has kept its lobby, a start, its results and every phase", () => {
    const games = (sets.at(-1)?.rooms ?? []).map(({ data }) => JSON.parse(data).game?.state.phase ?? "none");
    expect(new Set(games)).toEqual(new Set(["none", ...safety.phases]));
    expect(games.filter((phase) => phase === "none")).toHaveLength(3);
  });

  describe.each(sets)("rooms of release $number", ({ rooms }) => {
    it.each(rooms.map((room) => [room.label, room] as const))("plays on from %s", (_label, room) => {
      expect(openKept(safety, room)).toEqual([]);
    });
  });
});
