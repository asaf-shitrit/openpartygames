// The files of saved rooms are only worth something while nobody can quietly change one: a break
// would go away with the file that shows it. These put scripts/saved-rooms.mjs to work in a small
// repository of its own.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KEEP_DAYS, putBack, retired, SAVED_ROOMS, tamperedWith } from "./saved-rooms.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 0, 1);
const at = (day: number): number => START + day * DAY_MS;
const file = (game: string, number: number): string => `${SAVED_ROOMS}/${game}/${number}.json`;

let root: string;

function git(day: number, ...args: string[]): void {
  const date = new Date(at(day)).toISOString();
  const who = ["-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false"];
  execFileSync("git", [...who, ...args], { cwd: root, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
}

function write(name: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), text);
}

/** Merges files to main on a day. */
function release(day: number, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) write(name, text);
  git(day, "add", "-A");
  git(day, "commit", "-qm", `day ${day}`);
  git(day, "update-ref", "refs/remotes/origin/main", "HEAD");
}

function filesHere(): string[] {
  const names = fs.readdirSync(path.join(root, SAVED_ROOMS), { recursive: true }).map(String);
  return names.filter((name) => name.endsWith(".json")).toSorted();
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "saved-rooms-"));
  git(0, "init", "-q");
  release(0, { "games/pick/index.ts": "", "games/tap/index.ts": "", [file("pick", 1)]: "one", [file("tap", 1)]: "one" });
  release(10, { [file("pick", 2)]: "two" });
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("retired", () => {
  it("lets a file go a week after another took its place, and never the newest", () => {
    const released = [
      { file: file("pick", 9), landedAt: at(0) },
      { file: file("pick", 10), landedAt: at(10) },
      { file: file("tap", 1), landedAt: at(0) },
    ];
    expect(retired(released, at(10 + KEEP_DAYS))).toEqual([]);
    expect(retired(released, at(10 + KEEP_DAYS) + 1)).toEqual([file("pick", 9)]);
  });
});

describe("tamperedWith", () => {
  it("has nothing against a new file", () => {
    write(file("pick", 3), "three");
    expect(tamperedWith(root, at(11))).toEqual([]);
  });

  it("names a file that was changed or removed while a room may still be on it", () => {
    write(file("pick", 2), "regenerated");
    fs.rmSync(path.join(root, file("pick", 1)));
    expect(tamperedWith(root, at(11))).toEqual([file("pick", 1), file("pick", 2)]);
  });

  it("still does when the change is committed on a branch", () => {
    git(11, "rm", "-q", file("pick", 1));
    git(11, "commit", "-qm", "hide it");
    expect(tamperedWith(root, at(11))).toEqual([file("pick", 1)]);
  });

  it("lets an old file go once it is retired, and all of a game that was removed", () => {
    fs.rmSync(path.join(root, file("pick", 1)));
    fs.rmSync(path.join(root, SAVED_ROOMS, "tap"), { recursive: true });
    fs.rmSync(path.join(root, "games/tap"), { recursive: true });
    expect(tamperedWith(root, at(30))).toEqual([]);
  });
});

describe("putBack", () => {
  it("restores what main has and drops what this branch added", () => {
    write(file("pick", 2), "regenerated");
    write(file("pick", 3), "three");
    fs.rmSync(path.join(root, file("pick", 1)));
    putBack(root, at(11));
    expect(filesHere()).toEqual(["pick/1.json", "pick/2.json", "tap/1.json"]);
    expect(fs.readFileSync(path.join(root, file("pick", 2)), "utf8")).toBe("two");
  });

  it("clears out what no live room can be on", () => {
    putBack(root, at(30));
    expect(filesHere()).toEqual(["pick/2.json", "tap/1.json"]);
  });
});
