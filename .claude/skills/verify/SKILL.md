---
name: verify
description: Check a change to OpenPartyGames end to end before calling it done. Picks the test suites from the diff, runs them, and compares changed screens with their designs. Use after changing code, packs, copy or designs, before opening or updating a PR, and when asked to verify, test or review the UI of a change.
---

# Verify a change

`pnpm check` alone misses anything that only breaks in a real browser. Pick the suites from what changed, run them, look at the changed screens, then report what you saw.

## 1. See what changed

```sh
git fetch -q origin
git diff --merge-base --stat origin/main   # commits plus uncommitted edits
git status --short                         # new files the diff leaves out
```

On a stacked PR, use the PR's own base branch instead of `origin/main`.

## 2. Run the suites it needs

Always run `pnpm check`. Add every row that matches:

| Changed | Also run |
| --- | --- |
| What a screen draws: `games/*/src/ui`, `apps/web/src`, `packages/ui`, `packages/i18n` | `pnpm e2e:layout`, then step 3 |
| A flow, or how a screen behaves: joining, reconnecting, VIP controls, phases, buttons | `pnpm e2e:browser` |
| Game rules: `games/*/src/*.ts` | `pnpm e2e:browser` |
| `apps/worker`, `packages/protocol`, `packages/sdk` | `pnpm e2e:api` and `pnpm e2e:browser` |
| `design/` | step 3 for each changed artboard |
| Only `packs/` or docs | nothing more |

While iterating, narrow the run:

- One game's layout: `pnpm e2e:layout -g <game-id>`
- One browser spec: `pnpm e2e:browser <spec-name>`, e.g. `real-or-nah`
- The Imposter spec alone: `pnpm e2e:browser --project=imposter --no-deps`

A narrowed run is not the final check. Before a branch merges, run `pnpm verify`: it runs everything, keeps going after a failure, and logs to `.verify/`. Merging to `main` deploys to production.

The browser suites need Chromium once: `pnpm exec playwright install chromium`. Run the e2e suites in the background, one at a time. That includes `e2e:layout`, and one suite split by `--project`: they compete for the same machine, and the timeouts look like real failures.

## 3. Compare changed screens with their designs

For each changed screen that has an artboard in `design/canvas.json`:

```sh
node .claude/skills/verify/scripts/compare-screen.mjs PhoneImposterVote
```

It renders the artboard and the built screen at the same size and prints both PNG paths. Open both and compare layout, copy, type, color, icons and states. Names, avatars, drawings and timers differ because previews use their own sample data; that is not a gap.

- A screen with no artboard: `--screen <game>/<index> --size 390x844` (the TV is `1920x1080`). `/dev/screens` lists the ids.
- The other language: add `--locale he`. Check Hebrew whenever copy or layout changed.

If the design and the code disagree, don't assume the code is wrong: rules change after a screen is drawn. Say which one you think is right, and fix that one.

## 4. Read the results

- Look at pass counts, not just the exit code. In `e2e:browser`, the `imposter` project depends on `fast`, so one failure in `fast` means the Imposter spec never ran.
- Fix a failure at its root. Never skip or delete a test, loosen a threshold or add a lint disable.
- If a failure looks unrelated, prove it: run the same test on `origin/main` in a separate worktree.

## 5. Report

List each command with its result and counts, the screens you compared and any differences, and anything you did not run and why. Never report a suite as passing if it did not run.
