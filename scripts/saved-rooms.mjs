// Looks after the rooms that older releases saved, which scripts/saved-rooms.test.ts opens with the
// code of the day. They are in apps/worker/saved-rooms/<game>/<number>.json, the newest last.
//
//   pnpm saved-rooms          saves new rooms for each game whose saved form changed
//   pnpm saved-rooms --check  fails if a file that is on main was changed or removed too soon (CI)
//
// A file on main is what a live room may look like, so it is never written again: the command adds
// the next number, puts back a file that was changed, and removes one only when no live room can
// still be on it.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SAVED_ROOMS = "apps/worker/saved-rooms";

/**
 * How long a file stays once the one that replaced it is on main. A game ends by itself within the
 * hour, and a room is deleted two hours after its last connection. But a lobby somebody leaves open
 * is not saved again until something in it changes, and a deploy can fail or wait, so give it a week.
 */
export const KEEP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function git(root, ...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function linesOf(text) {
  return text.split("\n").filter((line) => line !== "");
}

const numberOf = (file) => Number(path.basename(file, ".json"));

/** The commit of main this checkout is built on: what is released, whatever this branch adds. */
function releasedCommit(root) {
  return git(root, "merge-base", "HEAD", "origin/main").trim();
}

/** Every saved file on main, and when it got there. A game that is gone has no rooms to look after. */
function releasedFiles(root, commit) {
  return linesOf(git(root, "ls-tree", "-r", "--name-only", commit, "--", SAVED_ROOMS))
    .filter((file) => fs.existsSync(path.join(root, "games", path.basename(path.dirname(file)))))
    .map((file) => {
      const landed = git(root, "log", "-1", "--first-parent", "--diff-filter=A", "--format=%ct", commit, "--", file);
      return { file, landedAt: Number(landed) * 1000 };
    });
}

/** The files no live room can still be on: each was replaced on main more than KEEP_DAYS ago. */
export function retired(released, now) {
  return released
    .filter(({ file }) =>
      released.some(
        (other) =>
          path.dirname(other.file) === path.dirname(file) &&
          numberOf(other.file) > numberOf(file) &&
          now - other.landedAt > KEEP_DAYS * DAY_MS,
      ),
    )
    .map(({ file }) => file);
}

/** The files on main that have to be here, unchanged. */
function keptFiles(root, commit, now) {
  const released = releasedFiles(root, commit);
  const gone = new Set(retired(released, now));
  return released.map(({ file }) => file).filter((file) => !gone.has(file));
}

/** What this checkout did to files on main that a live room may still need. */
export function tamperedWith(root, now) {
  const commit = releasedCommit(root);
  return keptFiles(root, commit, now).filter((file) => {
    const here = path.join(root, file);
    return !fs.existsSync(here) || fs.readFileSync(here, "utf8") !== git(root, "show", `${commit}:${file}`);
  });
}

/** Leaves exactly the files on main that a live room may still need, as they are there. */
export function putBack(root, now) {
  const commit = releasedCommit(root);
  const kept = keptFiles(root, commit, now);
  fs.rmSync(path.join(root, SAVED_ROOMS), { recursive: true, force: true });
  for (const file of kept) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), git(root, "show", `${commit}:${file}`));
  }
}

function check(root) {
  const files = tamperedWith(root, Date.now());
  if (files.length === 0) return 0;
  console.error(`Rooms in play may still look like these, so they have to stay as they are on main:\n  ${files.join("\n  ")}`);
  console.error("Run `pnpm saved-rooms` to put them back. If a test then fails, the release would break those rooms.");
  return 1;
}

function refresh(root) {
  putBack(root, Date.now());
  // The test writes what is missing, then opens everything, old and new.
  const { status } = spawnSync("pnpm", ["exec", "vitest", "run", "--project", "scripts", "scripts/saved-rooms.test.ts"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, OPG_SAVE_ROOMS: "1" },
  });
  console.log(git(root, "status", "--short", "--", SAVED_ROOMS) || "The saved rooms are up to date.");
  return status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  process.exitCode = process.argv.includes("--check") ? check(root) : refresh(root);
}
