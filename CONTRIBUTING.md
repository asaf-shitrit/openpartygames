# Contributing to OpenPartyGames

Thanks for helping. This guide covers the ways in, the Game SDK, the pack format, and how review works.

By contributing you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute

- **Content packs.** Add word pairs, facts, superlatives or drawing prompts without touching git. Open the "Add word pairs", "Add facts", "Add superlatives" or "Add a drawing prompt" issue form and pick a pack. Packs are grouped by language, English first, then Hebrew; a Hebrew fact goes into a Hebrew pack. An Action validates the submission and opens a pull request. You can also edit `packs/` and open a PR yourself.
- **New games.** A game is a workspace package under `games/<id>/` built on the Game SDK. Read the SDK section below and mirror an MVP game.
- **Bugs and ideas.** Open a GitHub issue. For a new game idea, include a working name, one paragraph of rules, player count, the SDK capabilities it needs, and where its content comes from. See [ROADMAP.md](ROADMAP.md).

## Before you open a PR

Set up as in the [README](README.md#run-it-locally), then run `pnpm check` and make it pass. It runs the same gates as CI, in this order:

- `pnpm validate:packs`: every pack is valid, licensed and complete.
- `pnpm lint`: Oxlint, type-aware, with the anti-slop plugin. Warnings fail.
- `pnpm typecheck`: every workspace.
- `pnpm test`: Vitest, one project per workspace.
- `pnpm crap`: a CRAP score of at most 8 per function.
- `pnpm build`: the web bundle.

CI also runs the browser suites on every pull request: `pnpm e2e:layout` (every game screen at three phone sizes and the TV, in English and Hebrew), `pnpm e2e:api` and `pnpm e2e:browser` (real rooms against the Worker and a local D1). You do not have to run them locally. To try one, install the browser once with `pnpm exec playwright install chromium`. Run `pnpm e2e:layout` if you change what a screen draws: `pnpm check` stays green on a screen that overflows.

Never add `oxlint-disable` comments, edit `.oxlintrc.json`, or loosen coverage settings to make a check pass. Fix findings at the root.

A few rules are enforced by tests, so `pnpm test` fails when you break them:

- Every key in the `en` dictionary has a `he` twin with the same `{placeholders}` (`packages/i18n/src/placeholder-parity.test.ts`). Player-visible copy comes from `packages/i18n`, never hardcoded.
- Every `en` string is rendered by some gallery screen, so the layout suite measures it (`apps/web/src/i18n-render-coverage.test.tsx`). Give a new string a preview. `apps/web/src/dev/unrendered-copy.ts` may only shrink.
- Every list of games holds the games the Worker serves (`scripts/game-registry.test.ts`). A new game fails it until it has screens, a landing entry, previews and copy, and until `scripts/pack-content.ts` says how its screens show its packs.
- Every artboard in `design/canvas.json` names the preview that renders it, or `null` (`apps/web/src/dev/design-map.test.ts`). Renaming a preview label means updating its artboard.

A new screen needs an accepted design in `design/` before it is built, and it has to work at phone sizes in English and in Hebrew (right to left). See [CLAUDE.md](CLAUDE.md) for the rest of the project's rules.

## The Game SDK in brief

A game is one pure, deterministic rule module plus React UI.

- `games/<id>/src/index.ts` exports a `GameDefinition`: phases, scoring, and a `setup`/`onAction`/`onDeadline` state machine over plain JSON state.
- Each game parses its own player input with a zod `actionSchema`. Untrusted input is parsed at the boundary; nothing else takes `unknown`.
- Rules are pure and deterministic. No `Date.now()`, `Math.random()`, timers or I/O. Use `ctx.now` for time and `ctx.rng` for randomness, so replays and tests are reproducible.
- A player's view must never contain another player's secret — not the imposter's identity, not the decoy word, not which option is the truth.
- `games/<id>/src/ui/` exports a `GameUi` with a Host component (the shared screen) and a Phone component (one player's view).
- Playing with no shared screen is **opt-in**. A game that can carry its whole ceremony on a phone sets `noTv: true` on its `GameDefinition`; one that says nothing stays shared-screen only, and the picker explains why rather than hiding it. The Phone component then receives a `stage` prop, which is the host view unchanged and `null` in a room with a shared screen — so `stage !== null` is the flag, and a game can never put something on the stage that is not already on the shared screen. Each stage section lives in its own small file under `src/ui/stage/`; the existing phase switch keeps owning dispatch. `games/most-likely-to/` is the worked example.
- Reactions are **opt-in** too: `canReact(state)` on the `GameDefinition`, true only on phases where nobody has anything to do but watch. Those are also the phases a mid-game joiner sees, so export a `Watch` component from `src/ui/` that draws the host view at phone size.
- Phones are silent with no shared screen, so **every audio cue needs a visual equivalent** there, and a verdict needs a visible change large enough to read with no sound and no buzz — iOS Safari has no Vibration API, so an iPhone gets neither.

### Shared helpers

Use these instead of copying them from another game. The rules are in `@opg/sdk`, and the drawing UI in `@opg/ui`.

| For | Use |
| --- | --- |
| Ending a phase early | `everyoneDone(wait)` to close it, otherwise `graceDeadline(state, wait, ctx)`, which gives players who dropped a short grace. `wait` is a `PhaseWait`: who the phase waits for, and when each of them is done. Call `graceDeadline` from `onPlayersChanged` too |
| A turn that waits for one player | `pullInDeadline` while they are away, `restoreDeadline` when they are back |
| Room options | `inputMs`, `revealMs` and `isQuick` |
| Scores | `addPoints`, and `roundMultiplier` for a doubled final round |
| A player leaving | `withoutKey` for each per-player record, `survivingVotes` for votes between players |
| Awards | `topAward(id, counts, threshold)` |
| Comparing typed answers | `answersMatch` and `normalizeAnswer` |
| Passing work around the table | `chainHeldBy` and the rest of `chain.ts` |
| A drawing in the rules | `doodleSchema` and `strokeSchema` to parse it, `editDoodle` for strokes, undo and clear. The game still checks whose drawing it is |
| Drawing on the phone | `DoodlePad`; `sendStrokes` to upload what the room does not have; `writeDoodleMirror` and `restoreDoodleMirror` to survive a reload; `SQUIGGLE_DOODLE` for a player who can't draw |
| Splitting strokes for another kind of message | `splitStrokes(strokes, frameLength)` |

`games/most-likely-to/` shows the phase, score and award helpers in the least code, and `games/sketch-phone/` the drawing ones. If a rule in your game differs on purpose, keep the difference in your game and say why there.

### The safety suite

Every game has to keep the same rules, and one suite checks them all by playing each game with its own bots through the real room engine. It runs at the smallest, a middle and the largest player count, and again with phones only for a game with `noTv`:

- Every action the game accepts gets played, so none goes unchecked.
- What a player sends, and what the game deals, reaches no other screen before its reveal, a late joiner's included.
- Every secret the game deals is listed in its entry.
- A player who drops and comes back finds their seat, their screen, the phase's original deadline and the timer bar as they left it.
- The game goes on without whoever leaves, the VIP included, and a kicked player leaves no score behind.
- When every phone drops, a phase that waits on two or more players keeps the time it had.
- In such a phase, what a player sent counts once the time is up, whoever has dropped since.
- A vote that names a player who is then kicked is not kept, and whoever cast it may vote again. A vote for something they made, such as a title on the ballot, stays, and so does a count the reveal has already shown.
- When the last player a phase waits for is kicked, the phase ends, even if everyone else who is done is away. A phase that one player paces, such as a presenter's, may play on by its clock.
- A room saved and restored before every move, on a fresh copy of the game's code each time, plays on exactly like one that never was and has another room beside it. Anything a game keeps in a module variable fails this.
- The rules, the views and the helpers they share never edit a state in place.
- Every phase ends by itself, and every game finishes, even with every phone gone.
- Malformed, late, repeated and misplaced actions change nothing and never throw, and neither does an action from a player whose move it is not.
- Points land only as a reveal begins, match what each phone shows, and add up to the final scores.
- Every message and the saved room stay under their limits in the heaviest game the rules allow.

To join, a new game provides one file, `games/<id>/src/fixtures/safety.ts`, exporting a `GameSafety` entry:

- `game`, and `phases`: all of them. The suite fails if the bot cannot reach one.
- `screens`: the schemas the web app parses the host's and the player's views with.
- `actions`: for each action, `"open"` or the phases that show it.
- `dealt`: for each secret the game deals, how to change it in the state and who may know it. Change everything that gives the secret away: a fact's other spellings, decoys and source as well as its answer.
- `points`: the points a phone shows for the reveal on stage.
- `heaviest`, only if players send more than a line of text: a bot that sends as much as the rules accept.
- `rarely`, only if the bot leaves an action out: a move such as an undo, or one that is the VIP's alone.
- `harmless`, only if the game deals something hidden that is no secret, such as the order of play.
- `waitsInFull`, only if a phase should run its whole time for a player who dropped.

The views must carry `phase` and `totals`. Export the file as `./safety` in the game's `package.json` and add the entry to `SAFETY` in `apps/worker/src/fixtures/safety-entries.ts`; a game in `GAMES` without one fails the suite. `games/most-likely-to/` has the shortest entry.

The suite finds a secret you forgot by dealing the same game with other dice: a field that comes out differently, and that the TV does not show before the first reveal, has to be in `dealt` or `harmless`. It cannot find one that no dice decided, such as a role that goes by seat, or one the TV already shows by mistake. It names a field once for every item that has it (`facts.*.answer`), so list the item on stage as well as those to come.

Then run `pnpm saved-rooms` once and commit the file it adds; see the next section.

`scripts/shipped-packs.test.ts` then plays every game in one room, one after another, on the packs we ship in each language. A new game is in it as soon as it is in `GAMES`, and needs packs in both.

Run it with `cd apps/worker && pnpm exec vitest run src/game-safety.test.ts`, and one game with `-t "<id>, "`. A failure names the moment and the field.

### Changing what a room saves

Merging to main deploys, and a deploy restarts every room. Each game in progress goes on from what the release before it saved, so **new code has to open what older code wrote**. `scripts/saved-rooms.test.ts` checks this with rooms that released code really saved, in `apps/worker/saved-rooms/<game>/`: the lobby, a start, every phase and the results, with a TV, on phones alone and with a player gone. Today's code has to open each one, keep its scores and choices, draw every screen, and play the game to its end.

What a room saves is your game's state, and the fields `RoomCore` keeps around it. To change it:

| Change | How |
| --- | --- |
| Add a field | Make it optional and give it a default where you read it (`state.lap ?? 1`). Say in its comment that older saves lack it |
| Remove a field | Just stop reading it |
| Rename a field, or change its type or meaning | Add a new field under a new name, and read the old one when the new one is missing. Never give an old name a new meaning |
| Make an optional field required | Wait until the last saved room without it is gone (below), then drop the default |
| Remove a phase | In two releases. First stop entering it, but keep its deadline, its actions and its screens, so a room that is in it can leave. Delete it once the last saved room in it is gone |

When you change what is saved, the test says so and asks for `pnpm saved-rooms`. It adds a file with the next number, saved by your code, and leaves the older ones as they are. Commit it with your change.

- **If an older room fails, fix the code, not the file.** People may be playing that room when you merge. The command puts back any file from main that was changed or removed, and CI refuses a pull request that does either (`pnpm saved-rooms --check`).
- An old file goes a week after the one that replaced it reached main, since by then no live room can be on it. The command removes it when you next run it, whatever you are working on. That is when code that was only there for older rooms can go too.
- If a merge from main conflicts in `apps/worker/saved-rooms/`, finish the merge with either side and run the command again.

The test compares fields, their types and keywords such as phases. It cannot tell when a number starts to mean something else, which is why that needs a new name. It also does not cover what the Worker stores beside the room, such as the grace window (`apps/worker/src/room-hub.ts`), so keep new fields there optional as well.

Required tests for a game:

- An entry in the safety suite, above.
- Unit tests for the rules: each phase transition, scoring and edge cases.
- A bot playthrough at 3 players and at 8 players, including a disconnect and rejoin, using the SDK testing harness.
- UI tests with `@testing-library/react` for the Host and Phone components.
- A game declaring `noTv` also needs a test asserting its stage deep-equals its host view across every phase, so the two cannot drift.

## Content packs

Packs are JSON files under `packs/`. The rules live in `scripts/pack-rules.mjs`; CI runs the same rules.

- `packs/imposter/*.json` holds word-pair packs (`kind: "word-pairs"`).
- `packs/real-or-nah/*.json` holds fact packs (`kind: "facts"`).
- `packs/most-likely-to/*.json` holds superlative prompt packs (`kind: "superlatives"`).
- `packs/doodle-bluff/*.json` holds drawing-prompt packs (`kind: "drawing-prompts"`).

Every pack declares:

- `id` — kebab-case, and it must match the filename.
- `name`, `attribution`. `attribution` must be non-empty for `CC-BY-4.0` and `CC-BY-SA-4.0` packs.
- `kind` — `word-pairs` in `packs/imposter/`, `facts` in `packs/real-or-nah/`, `superlatives` in `packs/most-likely-to/`, `drawing-prompts` in `packs/doodle-bluff/`.
- `rating` — `family`, `teen` or `adult`.
- `language` — `en` or `he`. A Hebrew room lists only Hebrew packs, so a `he` pack's `name` must be written in Hebrew and an `en` pack's `name` must not contain Hebrew.
- `license` — `CC0-1.0`, `CC-BY-4.0` or `CC-BY-SA-4.0`.
- `items` — a non-empty array.

Word pairs are `{ "crew": "...", "decoy": "..." }`:

- both fields lowercase, non-empty, at most 24 characters
- `crew` and `decoy` must differ
- no duplicate `crew` values, within a pack or across packs

Facts are `{ id, prompt, answer, alternates, decoys, source }`:

- `id` — non-empty and unique within the pack
- `prompt` — exactly one `____` blank; the same prompt (compared after normalizing) must not appear in two packs
- `answer` — non-empty, at most 40 characters
- `alternates` — array of other accepted spellings
- `decoys` — at least 2, and none may normalize to the answer or an alternate
- `source` — `{ "title": "...", "url": "https://..." }`; every fact cites its source

Superlatives are `{ id, prompt }`, where `prompt` finishes "Who's most likely to …?":

- `id` — non-empty and unique within the pack
- `prompt` — at most 80 characters, starts lowercase, no ending `?`, `.` or `!` (the game adds the question mark)
- no prompt may start with "most likely", "who" or "to", or repeat another prompt in the pack or in another superlatives pack
- keep it playful: habits, quirks, harmless hypotheticals. Nothing about looks, bodies, intelligence, money, dating, alcohol or drugs, crime, health or protected traits. Family and teen packs are on by default, so every prompt has to be fine in a classroom.

Drawing prompts are `{ id, prompt, houseTitles }`:

- `id` — non-empty and unique within the pack
- `prompt` — something drawable, at most 60 characters, starts lowercase, no ending `?`, `.` or `!`, no giveaway words like "the word", "spell" or "written" (it has to be drawn, not written)
- no prompt may repeat another prompt in the pack, and the same prompt must not appear in two different packs
- `houseTitles` — at least 4 believable fake titles for the drawing, none matching the prompt or each other once normalized, each at most 60 characters

## Licensing

Contributions are inbound = outbound: what you send is licensed the same way it ships. No DCO, no CLA.

- Code is AGPL-3.0.
- Packs are licensed under their declared license, CC BY-SA 4.0 by default.
- Every fact keeps a source URL, and facts must be paraphrased from the cited source, not copied.
- No NonCommercial content. For example, Cards Against Humanity's CC BY-NC-SA cards are off limits.
- No Jackbox names, text, art or audio. Game mechanics can be reused; names, text and art cannot. "Inspired by" references are fine in docs.
- Audio is CC0, or CC BY with attribution on the in-app credits screen and in the repo.

## Review and maintainers

At launch only the maintainer merges. That keeps review load and security review in one pair of hands while the codebase is young.

Active contributors can be promoted to maintain an area — a game, or content packs. If you have landed several reviewed changes in an area and want to own it, say so in an issue. Area maintainers review and merge within their area; the project maintainer keeps the final say on releases and cross-cutting changes.

## Questions

Open a GitHub issue, or comment on the issue or pull request you're working from.
