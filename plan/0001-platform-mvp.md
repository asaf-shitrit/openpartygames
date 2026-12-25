# Plan: OpenPartyGames platform MVP

Author: Asaf Shitrit. Status: in progress.
Inputs: [intent/0001-platform-mvp.md](../intent/0001-platform-mvp.md), the design screens in [design/](../design/) (static `.dc.html` mockups; open them in a browser at their frame size), and the contracts in `packages/protocol/src/index.ts` and `packages/sdk/src/types.ts`.

The spec stage is folded into this plan: game rules, scoring and the room engine rules below are the requirements.

## Architecture

```
Phone / TV browser ──HTTP──▶ Worker (apps/worker) ──▶ static assets (apps/web/dist)
        │                         │
        └──WebSocket /ws/CODE────▶ Room Durable Object (one per room code)
                                   ├─ RoomCore (packages/sdk): pure room + game engine
                                   ├─ games (games/*): pure GameDefinitions
                                   └─ D1: content packs, daily room counter, match stats
```

- **Server-authoritative.** RoomCore is a pure, deterministic state machine. The Durable Object is a thin adapter: it feeds messages, the clock and content into RoomCore, persists `room.snapshot()` after every change, re-broadcasts views, and arms an alarm for `room.nextDeadline()`.
- **Full views, no diffs.** After every change each socket gets its own complete view (`hostView` or `playerView`). Rooms have at most 9 sockets, so this stays small and makes reconnects trivial.
- **No secrets on the wire.** A player's view never contains another player's secret (imposter identity, decoy word, which option is the truth).
- **Deploy-safe.** Deploys restart every Durable Object and drop sockets. Clients reconnect with their token and receive their view again; the snapshot makes this invisible apart from a short "Reconnecting…".

## Repository layout

```
apps/web/            React 19 + Vite app: host stage (TV) and phone UI
apps/worker/         Worker entry, Room Durable Object, D1 migrations, wrangler.jsonc
packages/protocol/   Wire types + parseClientMessage (DONE, contract)
packages/sdk/        Game SDK types (DONE, contract), rng, RoomCore, text utils, testing harness
packages/ui/         Doodle Notebook UI kit: tokens, fonts, components, avatars, GameUi type
games/imposter/      src/index.ts (GameDefinition), src/*.test.ts, src/ui/ (React Host/Phone)
games/real-or-nah/   same shape
packs/imposter/      word-pair packs (JSON)
packs/real-or-nah/   fact packs (JSON)
scripts/             validate-packs.mjs, build-pack-seed.mjs
```

Workspace packages export TypeScript source directly (`"exports": {".": "./src/index.ts"}`); Vite, Wrangler and Vitest compile it. Dependencies are already installed; jobs must not add or upgrade dependencies (report back instead).

## Room engine rules (packages/sdk/src/room.ts)

- `createRoom` starts in `lobby`, `lobbyScreen: "join"`, unlocked, `selectedGameId` = first game in `games`.
- **Host:** `host-hello` with the right token replies `welcome{role:host}`; a wrong token replies `error host-token-invalid`. Several host sockets may be connected.
- **Join** (`join` from an anonymous caller):
  - With a `token` matching a player: rejoin. Same id, score and seat; mark connected; reply `welcome` with the same token.
  - Otherwise a new player. `cleanPlayerName` → `name-invalid`; case-insensitive duplicate → `name-taken`; 8 players → `room-full`; locked → `room-locked`. Id and token come from `newToken()`. The new player gets the first free avatar automatically.
  - Joining during `starting`/`in-game` sets `waitingForNextGame: true`; they are not in the running game.
  - A name matching a seat with no connected socket that is not dealt into the starting or running game reclaims that seat (same id, crowns and avatar) under a fresh token, so a player who switched devices gets back in; the old token stops working. A connected seat, or one in the running game, still answers `name-taken`; a locked room answers `room-locked`.
- **Start:** a player disconnected for `STALE_SEAT_MS` (60s) or longer when the VIP starts is not dealt in; they are marked `waitingForNextGame` and play the next game.
- **Avatars:** `set-avatar` taken by someone else → `avatar-taken`.
- **VIP:** the first player to join. If the VIP is kicked, or disconnected for more than 60 seconds (checked by `tick`; include it in `nextDeadline`), VIP passes to the earliest-joined connected player.
- **VIP-only messages** (anyone else → `not-vip`):
  - `pick-game` (lobby only): unknown id → `invalid-action`. Sets `lobbyScreen: "pick"`.
  - `set-pack` (lobby only): pack must match the selected game's `contentKind`. Sets `lobbyScreen: "pick"`. Pack defaults: on for family/teen, off for adult (per room, keyed by pack id).
  - `set-locked` (any phase).
  - `kick` (not yourself): remove the player, emit `disconnect-player`. If a game is running, call `onPlayerRemoved`. If fewer than the game's `minPlayers` remain, end the game (not completed).
  - `start-game` (lobby): needs connected non-waiting players ≥ `minPlayers` (else `not-enough-players`), no more players to deal in than `maxPlayers` (else `too-many-players`) and ≥ 1 enabled pack (else `invalid-action`). Moves to `starting` and emits `load-content` with the enabled pack ids and a `startId`, a number no other start in the room has. Game players = all non-waiting players at this moment.
  - `set-room-options` (lobby only): `length` and/or `pace`, only what changed. Sets `lobbyScreen: "pick"`. See "Length, pace and Next" below.
  - `skip-phase` (in-game): calls `onDeadline` immediately. With `phaseStartedAt` (what the "Next" button sends) it does nothing unless the running phase started then, so a double tap or a tap as the timer ends never skips the phase after.
  - `end-game` (in-game): back to lobby with `lastResult` from current scores; no crowns; emits `game-finished{completed:false}`.
- **Length, pace and Next (#219):** `options: { length: "standard" | "quick", pace: "normal" | "relaxed" }` belong to the room: in the snapshot (a snapshot without them loads as standard and normal), in every view, kept from game to game. A game reads them from `ctx.options`; since they change only in the lobby, they hold for a whole game.
  - *Quick* is about half the rounds: Imposter 4 words, Real or Nah 4 facts, Most Likely To 6 rounds, Doodle Bluff one drawing each. Doodle Bluff at 6–8 players and Sketch Phone at any size play no differently; `GameSummary.hasQuick` says so and the lobby tells the VIP. Doubled final rounds count from the shorter end. `GameSummary.minutes` follows the length, not the pace.
  - *Relaxed* gives 1.5 times as long to write, draw, describe, guess and vote (`inputMs`). Beats, backstops and presenter timers stay. The two fixed 12s reveals (Most Likely To, Doodle Bluff) stay up 6s longer (`revealMs`).
  - *Next:* a game says how far into a reveal or result its main beat lands (`nextAfterMs`), the view carries that as `game.nextAt`, and from then on the VIP's phone shows a "Next" button. Sketch Phone's replay has none: its presenter paces it.
- **`beginGame(content, now, startId)`:** if the content has no items, call `abortStart`. If the game sets `requiresAllItems` and there are fewer items than its `itemsNeeded(playerCount)`, return to the lobby with `not-enough-prompts`; any other game plays a shorter game. Otherwise `setup` and move to `in-game`. `abortStart(now, startId)` returns to lobby. Both do nothing when `startId` is not the pending start: a load can outlive the 15s its start is given, and the VIP may have started another game since.
- **No repeats in a room:** RoomCore remembers the ids of the items its games dealt, per content kind (`usedItemIds`, in the snapshot, never in a view). `beginGame` hands `setup` only unplayed items. When fewer than the game's `itemsNeeded(playerCount)` are left, it adds just enough played ones (picked with the room rng) to reach that number, and the list starts over from what that game dealt. Ids come from the game's `usedContentIds(state)`, read once after `setup`, so a start that fails records nothing. Games of the same kind share a list (Doodle Bluff and Sketch Phone); a word pair's id is its `crew` word.
- **`game-action`** from a player in the game: `parseAction` null → `invalid-action`; else `onAction`.
- **`tick(now)`:** repeatedly apply `onDeadline` while `nextDeadline <= now` (cap at 50 iterations), and handle the VIP disconnect timeout.
- **Game over** (checked after every game change): `scores`; winners = everyone with the top score if it is > 0; winners get `crowns + 1`; set `lastResult`, `lobbyScreen: "results"`; clear `waitingForNextGame`; emit `game-finished{completed:true}`.
- **Reactions** (`react`, one of `haha`, `whoa`, `clap`, `sus`): never reach `handle`, because they change nothing in the room. `canReact(playerId)` says whether one is welcome: the player holds a seat (waiting for the next game counts) and the running game's optional `canReact(state)` is true. `drawsStage(caller)` says who sees it: the host, and every phone in a room with no shared screen. Games open them only on phases where everyone is watching: Imposter's reveal and result, the reveals of Most Likely To and Real or Nah, Doodle Bluff's reveal and gallery, Sketch Phone's replay and favourite. Nothing in the lobby takes them, the finale included.
- **Views:** `game` is `{id, view, stage, canReact, deadline, timerStartedAt}` in-game. Waiting players get `view: null`, and the public stage while `canReact` is true (plan 0004 §4). Game context `players` are the game's players (with current names/avatars); `connectedIds` are those of them connected now.
- **Snapshot:** everything, including rng state, tokens, host token, pack catalog and game state. `restoreRoom(snapshot, games, newToken)` resumes exactly.
- `isIdleSince(now, idleMs)`: no socket connected and no game running for `idleMs`.

`normalizeAnswer(text)`: lowercase, trim, strip punctuation, drop a leading "a ", "an " or "the ", collapse inner whitespace. `answersMatch(a, b)` is the comparison the games use: normalized equality, or equality but for Hebrew's attached article ה on one side ("הכלב" matches "כלב"). ה is not stripped, because many words begin with it.

### Testing harness (packages/sdk/src/testing.ts)

- `runBotPlaythrough(options: PlaythroughOptions): PlaythroughResult` drives a real RoomCore:
  1. Create the room and send `host-hello`.
  2. Join N bots (names Bot1…BotN) and have the VIP pick the game.
  3. `start-game`, then `beginGame(content, now, startId)`.
  4. Loop: each player's bot policy acts on its own `playerView`. When no bot acts, advance the fake clock to `nextDeadline()` and `tick`.
  5. With `disconnectRejoin`, disconnect bot 2 partway through and rejoin it by token a few steps later. Assert the same player id and a non-decreasing score.
- `createMemoryContentSource(packs)` is the in-memory `ContentSource` for tests.

## Imposter (games/imposter)

Constants (export them; the UI uses them): `WORDS_PER_GAME = 6`, `WORD_CHECK_MS = 8000`, `TWO_LAP_MAX_PLAYERS = 5`, `DISCUSS_MS = 90000`, `VOTE_MS = 45000`, `REVEAL_MS = 7000`, `LAST_CHANCE_MS = 25000`, `RESULT_MS = 8000`, `POINTS_PER_WORD = 1000`, `POINTS_PER_CORRECT_VOTE = 500`, `POINTS_LAST_CHANCE_STEAL = 500`, `POINTS_CAUGHT_BEFORE_STEAL = 250`. Content kind `word-pairs`. min 3, max 8 players, `minutes: 20`.

- **Setup:** pick `min(6, items.length)` pairs without repeats (rng shuffle). Per word, swap crew/decoy with 50% chance. The imposter is picked with rng, avoiding the previous word's imposter when possible.
- **Phases per word:**
  1. `word-check` (8s): everyone reads their phone.
  2. `clues`: turn order starts at player index `wordIndex % n` and wraps. The imposter can go first: a seat they never took would prove its player innocent. The table sets the pace: the speaker ends a turn with `{type:"done"}`, and `CLUE_STALL_MS` (120s) only rescues a turn whose tap never lands. Speakers not in `connectedIds` are skipped immediately.
     - **Laps:** 2 when `playerIds.length <= 5`, else 1, frozen when the word's clues start. Three to five clues are too few to tell a careful crew member from a lucky imposter. Lap 2 is lap 1's circle started one seat later (A B C D, then B C D A). A straight reverse would give D two clues in a row; this doesn't, and it gives A, who opened with nothing to go on, the last word. If the seats in between are empty and it would still repeat the last speaker, lap 2 keeps lap 1's order.
  3. `discuss` (90s backstop): the table argues out loud. The room's VIP (`ctx.vipId`) opens the vote with `{type:"open-vote"}`, ignored from anyone else. Nothing pulls the deadline in when the VIP drops: the room hands the crown on after 60s, and at 90s the vote opens by itself. Each phone keeps its own word, covered until tapped.
  4. `vote` (45s): `{type:"vote", target}` once, for anyone but yourself. Ends early when every connected game player has voted.
  5. `reveal` (7s): count votes. **Caught** = one unique top vote-getter, and it is the imposter.
  6. If caught, `last-chance` (25s): the imposter sends `{type:"guess", text}` once. It ends on the guess or the deadline.
  7. `result` (8s), then the next word or game over.
- **Scoring per word:**
  - Caught, wrong or missing guess: every player who voted for the imposter gets +500.
  - Caught, right guess (`isStealingGuess`: `answersMatch` with the crew word is right, else `answersMatch` with the decoy is wrong, else `isCloseGuess` with the crew word decides: an English singular or plural, or one typo when both words have 5+ letters): imposter +500, every player who voted for the imposter gets +250.
  - Not caught: imposter +1000.
  - The last word pays double for every award above, the steal and the caught-before-steal points included ("Final rounds" below). A cancelled word pays nobody, so it is never marked as doubled.
- **HostView:**
  - Always: `phase`, `wordNumber`, `wordCount`, `playerIds`, `clueOrder`, `clueLap` (`{number, count}`, null outside `clues` and on a one-lap table), `currentSpeakerId`, `doneSpeakerIds` (this lap), `votedIds`, `totals`.
  - From `reveal` on: `tally: Record<PlayerId, PlayerId[]>`, `imposterId`, `caught`, `decoyWord`.
  - In `result` only: `crewWord`, `guess`, `guessCorrect`, `pointsThisWord`.
- **PlayerView:**
  - Always: `phase`, `wordNumber`, `wordCount`, `role: "crew" | "imposter"`, `word` (their own word only), `clueOrder`, `clueLap`, `currentSpeakerId`, `isMyTurn`, `nextSpeakerId`, `myVote`, `voteCandidates`, `votedCount`, `totals`.
  - From `reveal` on: `imposterId`, `caught`.
  - `last-chance`: `isMyLastChance`, `decoyWord` (imposter only), `myGuess`.
  - `result`: `crewWord`, `guess`, `guessCorrect`, `myPoints`.
  - A crew member's view never has the decoy word or `imposterId` before reveal.
- **Bot:** done on my turn; waits out the table talk; vote for a random candidate; as a caught imposter, guess its own decoy word.

## Real or Nah (games/real-or-nah)

Constants: `FACTS_PER_GAME = 6`, `WRITE_MS = 60000`, `VOTE_MS = 30000`, `REVEAL_MS = 12000`, `LIE_MAX_LENGTH = 40`, `MIN_OPTIONS = 4`. Content kind `facts`. min 3, max 8, `minutes: 15`.

- **Setup:** pick `min(6, items.length)` facts without repeats.
- **Phases per fact:**
  1. `write` (60s): `{type:"lie", text}`. Clean the text (trim, collapse spaces); it must be 1–40 characters.
     - If it matches the answer or an alternate (`answersMatch`), reject with `lieError: "truth"`.
     - If it matches another player's accepted lie (`answersMatch`), reject with `lieError: "duplicate"`.
     - Any other invalid text gets `lieError: "invalid"`.
     - `{type:"auto-lie"}` is "Lie for me" ("Lie for me" below).
     - One accepted lie per player. The phase ends early when every connected game player has one.
  2. **Build options:** the truth, plus every accepted lie, plus house decoys (skip any that match an existing option) until there are at least 4. Shuffle, and give ids `o1…`.
  3. `vote` (30s): `{type:"pick", optionId}` once; you can't pick your own lie. Ends early when every connected game player who can pick has picked.
  4. `reveal` (12s), then the next fact or game over.
- **Scoring per fact:** +1000 for picking the truth. A lie's author gets +500 per player it fooled, or +250 if it came from "Lie for me". House decoys have no author and pay nobody. The last fact pays double ("Final rounds" below).
- **HostView:**
  - Always: `phase`, `factNumber`, `factCount`, `prompt`, `playerIds`, `submittedIds`, `votedIds`, `totals`.
  - From `vote` on: `options: {id, text}[]`.
  - In `reveal`: `reveal: { truthOptionId, answer, source, foundByIds, lies: {optionId, text, authorId | null, fooledIds, points}[] }`, `pointsThisFact`.
- **PlayerView:**
  - Always: `phase`, `factNumber`, `factCount`, `prompt`, `myLie`, `lieError`, `canAutoLie`, `submittedCount`, `playerCount`, `myPick`, `totals`.
  - From `vote` on: `options: {id, text, mine}[]`.
  - In `reveal`: `reveal` (same shape as the host's), `myPoints`.
  - No view reveals which option is the truth before `reveal`.
- **Bot:** submit `"bot lie <id> <factNumber>"`; pick a random option that isn't mine.

### Lie for me (issue #215)

A player with no idea taps "Lie for me" under the submit button. One tap picks an unused house decoy with `ctx.rng` and locks it in as that player's lie.

- **A real lie, at half price.** It is on the ballot, its author can't vote for it, the reveal names its author, and it counts for the awards. It pays `POINTS_PER_AUTO_FOOL = 250` per fooled player, doubled on the last fact.
- **Never the same answer twice.** The decoy matches neither the truth, nor a lie already in, nor another "Lie for me" lie. A lie typed later that matches it gets the ordinary `duplicate` message. All of these use `answersMatch`, for typed lies too, so a rejection never tells which kind of lie it met.
- **Nothing leaks before the reveal.** A player view carries only the boolean `canAutoLie`; it is false once that player has a lie or no decoy is left, and the button goes away. State keeps `autoLieIds`, which no view carries. The "Lie locked in" card shows every player their own lie, typed or not.
- **The reveal has no special mark.** The smaller points are the only difference.
- **Someone is removed.** While writing, their decoy is free again. During the vote it stays on the ballot and pays nobody. In the reveal it leaves the table like any other lie.

## Final rounds (issue #214)

The end of a game pays double, so a player who is behind can still win. Every award in the round doubles.

| Game | Doubled |
|---|---|
| Imposter | The last word |
| Real or Nah | The last fact |
| Doodle Bluff | The last drawing really played |
| Most Likely To | The last two rounds |
| Sketch Phone | Nothing |

- **One rule:** `roundMultiplier({ number, count }, finalRounds)` in `packages/sdk/src/final-round.ts`. It reads the game's own round count, so a small pack or a shorter game still ends on a doubled round.
- **Frozen when scored:** a game stores `pointsMultiplier` with the points it paid. Every view carries it, and every printed point value uses it. A room saved before this rule has no stored value, so the round it was showing keeps its normal points and no badge.
- **On screen:** a "2× Final Round!" badge beside the round number, on the TV header and the phone strip, for the whole round. Most Likely To says "Final Rounds!" with two left. As the round starts the TV plays `slam` and the phones buzz `award`; a screen that joins mid-round stays quiet.

## Content packs

`packs/imposter/<id>.json`:
`{ "id", "name", "kind": "word-pairs", "rating": "family"|"teen"|"adult", "language": "en", "license": "CC0-1.0"|"CC-BY-4.0"|"CC-BY-SA-4.0", "attribution", "items": [{ "crew", "decoy" }] }`

`packs/real-or-nah/<id>.json`: same header with `"kind": "facts"`, and items shaped like the `Fact` type (`prompt` with exactly one `____`, plus `answer`, `alternates`, `decoys`, `source`).

**`scripts/validate-packs.mjs` checks:**
- Pack header:
  - `id` is kebab-case and equals the filename.
  - `kind` matches the folder.
  - `rating`, `language` and `license` are allowed values.
  - `items` is non-empty.
- Word pairs:
  - `crew` and `decoy` are non-empty, at most 24 characters, and lowercase.
  - `crew` differs from `decoy`.
  - `crew` values are unique in the pack.
- Facts:
  - `id` values are unique.
  - `prompt` has exactly one `____`.
  - `answer` is at most 40 characters.
  - At least 2 decoys, none normalizing equal to the answer or an alternate.
  - `source.url` starts with `https://`.

Exit code 1 with a readable list of errors.

`scripts/build-pack-seed.mjs` runs the same validation, then writes `apps/worker/.wrangler/pack-seed.sql`: it deletes and reinserts every pack in `packs` and `pack_items`.

## Worker and Durable Object (apps/worker)

`wrangler.jsonc`:
- `main: src/index.ts`, `compatibility_flags: ["nodejs_compat"]`, and a recent `compatibility_date`.
- `assets`: `{ directory: "../web/dist", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: ["/api/*", "/ws/*"] }`.
- A `ROOMS` Durable Object binding for class `Room`, with migration `new_sqlite_classes: ["Room"]`.
- A D1 binding `DB` with `database_name: "openpartygames"`, a placeholder `database_id`, and `migrations_dir: "migrations"`.
- `vars: { DAILY_ROOM_CAP: "150" }`.
- Rate limit bindings `CREATE_LIMITER` (10/min) and `JOIN_LIMITER` (60/min) if this Wrangler version supports `ratelimits`. Code must work when they're absent.

Routes (`src/index.ts`):
- `POST /api/rooms`:
  - Rate limit by `CF-Connecting-IP`, then increment `daily_rooms(day)`. Over the cap → 429 `{error:"full-tonight"}`.
  - Pick a random code from `ROOM_CODE_ALPHABET` and call the `init` RPC on that stub, which returns false if the room is active. Retry up to 10 times.
  - Returns `CreateRoomResponse`. The host token comes from `crypto.randomUUID()`.
- `GET /api/rooms/:code` → `RoomInfoResponse` (rate limited, 404 for an unknown or invalid code).
- `GET /ws/:code` → rate limit, validate the code, forward the upgrade to the Room stub.
- `GET /api/health` → `{ok:true}`.

`Room extends DurableObject` (`src/room.ts`):
- Restore from `ctx.storage.get("room")` inside `blockConcurrencyWhile`. Use `setWebSocketAutoResponse` for `"ping"` → `"pong"`.
- Accept sockets with `ctx.acceptWebSocket` (hibernation). Keep the caller in `serializeAttachment`.
- `webSocketMessage`:
  0. A `react` leaves here: if `canReact` holds and the player's last one is at least 1.5s old, send `reaction {playerId, reaction}` to every socket that draws the stage. Anything else is dropped in silence. No snapshot, no storage, no alarm, no view broadcast, and it runs before the wake-up work that would write one. The cooldown is in memory, per player and not per socket.
  1. `parseClientMessage`; null → `error bad-message`.
  2. `room.handle`. When a `welcome` goes to a player, update that socket's attachment.
  3. Apply the result: persist, send the replies, broadcast views to every socket, run the effects, re-arm the alarm.
- `load-content`: read `pack_items` from D1 → `beginGame`. On any error → `abortStart`.
- `game-finished` → insert into `match_stats`, with the awake estimate from `src/awake-meter.ts`. The running count is saved inside the room snapshot, so it adds no write per message.
- `webSocketClose`/`webSocketError` → `setConnected(false)` when no other socket belongs to that player (or host).
- `alarm()` → `tick`. When `isIdleSince(now, 2h)`, delete storage. Otherwise re-arm for the earlier of the next deadline and the idle check.
- On `init`, load the pack catalog from D1 (`packs` table) into `setPackCatalog`.

`migrations/0001_init.sql`:
- `packs(id PK, name, kind, rating, language, license, attribution, item_count)`
- `pack_items(pack_id, idx, data JSON TEXT, PK(pack_id, idx))`
- `daily_rooms(day TEXT PK, count INTEGER)`
- `match_stats(id INTEGER PK AUTOINCREMENT, game_id, player_count, duration_ms, completed INTEGER, finished_at INTEGER)`

`migrations/0002_awake_estimate.sql` adds to `match_stats`:
- `awake_estimate_ms INTEGER NULL`: how long the game kept its Durable Object busy. Null when there is no whole count.
- `awake_partial INTEGER NULL`: 1 when a restart broke the count, 0 when it is whole, null for games recorded before the column.

## UI kit (packages/ui)

Match the Doodle Notebook designs exactly (tokens from `design/Main.dc.html` and the others):
- **Colors:** paper `#FBF8F1` with a 2px `#E4ECF6` grid, ink `#2B2B2B`, secondary `#555555`, marker red `#D7372B`, highlighter `#FFE45C`.
- **Borders:** wobbly radii, 4px ink borders, small tilts.
- **Fonts:** Permanent Marker for headings/stamps only; Atkinson Hyperlegible for everything else. Load them via `@fontsource` imports in `styles.css`, no Google Fonts requests.
- **Motion:** respect `prefers-reduced-motion`.

Exports:
- **Layout:** `Stage` (fixed 1920×1080 surface scaled to fit the window, letterboxed), `PhoneScreen` (max-width 480px column).
- **Surfaces and text:** `Card`, `StickyNote`, `LinedCard`, `Tape`, `Highlight`, `Marker`, `Stamp`.
- **Controls:** `Button` (primary/secondary, disabled), `Chip`, `Switch` (with On/Off text), `TextInput`.
- **Game pieces:** `Timer` (hand-drawn circle; props `deadline`, `clock`), `Avatar` (12 ids from `AVATARS`), `Crown`, `Tally`, `Icon` (sound, check, pencil, lock, eye-off, arrow-right, plus, reload, mask, cards, monitor).
- **Chrome:** `TvHeader` (wordmark variant; in-game variant with game name, progress, room chip, sound toggle), `PhoneStrip`, `PlayerChip`.
- **`useServerClock(serverNow)`** returns `ServerClock { now(): number }`, corrected for skew.
- **The `GameUi` type:**

```ts
export interface ServerClock { now(): number }
export interface GameUi<HostView = unknown, PlayerView = unknown, Action = unknown> {
  Host: React.ComponentType<{ view: HostView; room: HostRoomView; deadline: number | null; clock: ServerClock }>;
  Phone: React.ComponentType<{ view: PlayerView; room: PlayerRoomView; deadline: number | null; clock: ServerClock; send: (action: Action) => void }>;
}
```

Avatar SVG paths and colors are listed in `design/AVATARS.md`.

## Web app (apps/web)

Routes (a tiny pathname router, no router dependency):
- `/`: narrow touch screens (`(max-width: 700px) and (pointer: coarse)`) get the phone join screen. Otherwise the TV landing.
- `/join`: phone join screen.
- `/<CODE>` (matches `ROOM_CODE_RE`): phone join with the code prefilled, then the phone room at the same URL.
- `/host/<CODE>`: the host stage. Needs `localStorage["opg:host:<CODE>"]`; without it, show "This room is hosted on another screen".
- `/credits`, `/privacy`: static TV-style pages.

Connection (`useRoomSocket`):
- WebSocket to `/ws/<CODE>`. On open, send `host-hello` or `join` (with the stored `opg:player:<CODE>` token and name).
- Reconnect with backoff (0.5s → 5s). Ping every 25s.
- Expose `status: "connecting" | "open" | "reconnecting" | "closed"`, the latest `view`, `send`, and `lastError`.
- Show the reconnecting screen/overlay while `status === "reconnecting"`.

Screen mapping (design file → when it's shown):

| Surface | Condition | Design |
|---|---|---|
| TV | `/` landing | `TVLanding.dc.html` |
| TV | lobby, `lobbyScreen: "join"` | `Main.dc.html` |
| TV | lobby, `lobbyScreen: "pick"` | `TVGamePicker.dc.html` (add a Room chip to the header) |
| TV | lobby, `lobbyScreen: "results"` | `TVFinalScores.dc.html` |
| TV | create room returned full-tonight | `TVFullTonight.dc.html` |
| TV | `/credits` | `TVCredits.dc.html` |
| TV | in-game | game `Host` component (`TVImposter*.dc.html`, `TVRealOrNah*.dc.html`) |
| Phone | not joined | `PhoneJoin.dc.html` |
| Phone | just joined (once per join) | `PhoneAvatarPicker.dc.html` |
| Phone | lobby, not VIP | `PhoneLobby.dc.html` |
| Phone | lobby, VIP | `PhoneVIPControls.dc.html` |
| Phone | in-game, waiting | `PhoneWaitingNextGame.dc.html` |
| Phone | in-game | game `Phone` component (`PhoneImposter*.dc.html`, `PhoneRealOrNah*.dc.html`) |
| Phone | reconnecting | `PhoneReconnecting.dc.html` |

Dev: Vite on 5173 proxies `/api` and `/ws` (with `ws: true`) to `http://127.0.0.1:8787`, where `wrangler dev` runs.

## Order of work

**Wave 1** (parallel, disjoint folders):
1. `packages/sdk` implementation: rng, text, room, testing, plus tests.
2. `apps/worker`: Worker, Room DO, migrations, seed script integration.
3. `packages/ui` + `apps/web` shell and platform screens, with game components stubbed.
4. `games/imposter` logic, bot, rules tests, bot playthrough tests (3 and 8 players, disconnect/rejoin).
5. `games/real-or-nah` logic, the same way.
6. `scripts/validate-packs.mjs`, `scripts/build-pack-seed.mjs`, word-pair packs.

**Wave 2** (after wave 1 is verified):
7. `games/imposter/src/ui`: Host and Phone components.
8. `games/real-or-nah/src/ui`: the same.
9. Integration: game registry in the worker and web, end-to-end local run, CI workflow, README, CONTRIBUTING, LICENSE.

## End-to-end tests

Both suites run against the real Worker, Room Durable Object and a local D1 seeded from `packs/`, started by `wrangler dev` on a dedicated port with its own `--persist-to` directory (migrated and seeded by `scripts/e2e-setup.mjs`, wiped before each run).

- **API e2e** (`e2e/api/*.test.ts`, `pnpm e2e:api`, Vitest with its own config, not part of `pnpm test`): Node `ws` clients act as host and 3–4 phones.
  - Create a room over HTTP, connect the host, join players, set avatars, and have the VIP pick each game and start it.
  - Play complete games of Imposter and Real or Nah with simple policies driven by each client's own player view, until `lobbyScreen` is "results" and crowns are awarded.
  - Also cover a player socket closing mid-game and rejoining with its token (same seat and score), a non-VIP being refused, a wrong host token, a bad room code (404), and malformed frames getting `bad-message`.
- **Browser e2e** (`e2e/browser/*.spec.ts`, `pnpm e2e:browser`, Playwright + Chromium):
  - The web app is built and served by `wrangler dev` (production-like assets).
  - One desktop page is the TV; three mobile-viewport browser contexts are phones.
  - The TV clicks "Start a room"; the phones open `/<CODE>`, join with names, pick avatars; the VIP phone picks a game and starts it.
  - Players use the real phone UI (typing lies, voting, "I'm done", guesses) through a full game of each title, asserting the key TV text per phase and the final scores screen.
  - Also covers reconnecting: reload a phone mid-game and continue.
- The VIP phone gets in-game controls ("Skip" and "End game") from the room engine's `skip-phase` and `end-game`; the browser suite uses them only in a dedicated test.

## Risks

- **RoomCore is the riskiest piece:** VIP handoff, late joins and kicks mid-game. It gets the most tests.
- **Parallel jobs code against contracts before implementations exist.** Contracts are frozen for wave 1; changes go through the orchestrator.
- **Real or Nah content accuracy:** facts are hand-checked and every item cites its source; community packs go through PR review.
- **Wrangler feature drift** (rate limit bindings, assets config): verify with `wrangler dev` locally.
- **Durable Object billing:** keep message counts bounded (one view broadcast per change; no per-frame sync).

## Proof

- `pnpm validate:packs` passes.
- `pnpm typecheck` passes for every workspace.
- `pnpm test`: RoomCore unit tests, rules tests for both games, and bot playthroughs at 3 and 8 players with disconnect/rejoin, all green.
- `pnpm build` produces `apps/web/dist`.
- With `pnpm dev`, one TV tab and 3+ phone tabs (separate browser profiles or incognito) can create a room, join, pick either game and play it start to finish.
