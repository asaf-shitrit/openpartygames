# Plan: Quick Sketch (live drawing)

Status: **proposed. Nothing here is built.** The screens come first, as with Sketch Phone:
`design/TVQuickSketch*.dc.html`, `design/PhoneQuickSketch*.dc.html` and
`design/PhoneNoTvQuickSketch*.dc.html`, on the "Quick Sketch (proposed)" page of `design/canvas.json`.
Four choices (P1 to P4) wait for the maintainer's yes. No code starts before that.
Inputs: issue #177 (the intent this plan answers), [ROADMAP.md](../ROADMAP.md) (the Quick Sketch row),
[plan/0003-doodle-bluff.md](0003-doodle-bluff.md) for the stroke model and why live sync was left
out of it, [plan/0004-no-tv-mode.md](0004-no-tv-mode.md) for phone-only rooms.

One player draws on their phone. Everyone else watches the drawing appear and races to type what it
is. Then the pen moves to the next player.

## Waiting for the maintainer's yes

| | Proposed | Alternative | What the alternative changes |
| --- | --- | --- | --- |
| **P1. Phone-only rooms** | Opt in: `noTv: true`. Each guesser's phone carries the live drawing above the guess box | TV only | Drops the twelve `PhoneNoTv…` designs in each language, and the drawing only ever goes to the TV. The sync design stays the same |
| **P2. What players guess** | Answers of one to three words, at most 24 characters, in a new content kind, `sketch-answers` | Reuse `drawing-prompts` | No new packs, but "a cat riding a skateboard" cannot be typed in a race. It would need key-word matching, which is a different game |
| **P3. How a guess matches** | The SDK's `answersMatch`, plus three allowances: Hebrew final letters, optional ו and י, and spaces. A typo is "close", not right | Also accept one typo in words of five letters or more, and English plurals, as Imposter's last chance does (`isCloseGuess`) | Kinder on a phone keyboard. But some answers sit one letter from another word, and "close" already tells the player to fix it |
| **P4. Scoring** | A right guess earns 1,000 falling to 500 as the clock runs. The drawer earns 250 for each player who gets it | Points by finishing order (1,000, 900, 800, …) | Easier to say out loud, but two players half a second apart get different scores, and a slow connection decides it |

Room size stays 3 to 8 players, as on the rest of the platform.

Corrected on 2026-12-25 after three reviews and #239, #249, #253 and #258. P1 to P4 did not change.

## Rules

### A turn

| Phase | Length | Drawer's phone | Guessers' phones | TV |
| --- | --- | --- | --- | --- |
| `ready` | `READY_MS` = 5 s | The secret answer (`PhoneQuickSketchReadyDrawer`) | Who draws, and how to play (`PhoneQuickSketchReady`) | Who draws, and the order (`TVQuickSketchReady`) |
| `sketch` | `SKETCH_MS` = 75 s | The answer, the pad, how many got it (`PhoneQuickSketchDraw`) | The guess box and their own last guesses (`PhoneQuickSketchGuess`, `…Close`, `…GotIt`) | The live drawing, and each guesser's state (`TVQuickSketchDraw`) |
| `reveal` | `REVEAL_MS` = 8 s | What the drawing earned (`…RevealDrawer`) | What they earned (`…Reveal`) | The answer, who got it, standings (`TVQuickSketchReveal`, `…RevealNobody`) |

In a phone-only room the same phases use the `PhoneNoTv…` designs. The final scores use the platform's
existing screens.

- `sketch` ends early with `everyoneDone` once every guesser has it. Otherwise `graceDeadline` gives
  disconnected guessers the usual short grace. While the drawer is away `pullInDeadline` runs instead,
  since nobody else can draw; guesses still count, and the time comes back if they do.
- A guesser who has it cannot guess again that turn, so nobody can type the answer into the room's
  list.
- The only hint is the number of words. A letter count would mislead in Hebrew, where ו and י are
  optional. The drawer cannot swap the answer in version one; the VIP's Skip covers a bad one.
- There is no end-of-game gallery. A drawing is gone when the next turn starts.
- `reveal` takes reactions (`canReact`), and `nextAfterMs` offers the VIP "Next" there once the answer
  and points have landed, after 4 s. Someone who joined mid-game sees it through a `Watch` component.

### How many turns

Everyone draws the same number of times: `lapsFor(n) = max(1, floor(10 / n))`, or one lap in a *quick*
room. One full turn is 5 + 75 + 8 = 88 s. At a *relaxed* pace `inputMs` makes the sketch 112.5 s and
`revealMs` the reveal 14 s, so a turn is 131.5 s.

| Players | Laps | Turns | Longest game | Relaxed | Quick |
| --- | --- | --- | --- | --- | --- |
| 3 | 3 | 9 | 13.2 min | 19.7 min | 4.4 min |
| 4 | 2 | 8 | 11.7 min | 17.5 min | 5.9 min |
| 5 | 2 | 10 | 14.7 min | 21.9 min | 7.3 min |
| 6 | 1 | 6 | 8.8 min | 13.2 min | same |
| 7 | 1 | 7 | 10.3 min | 15.3 min | same |
| 8 | 1 | 8 | 11.7 min | 17.5 min | same |

Most turns should end before the clock, so real games run shorter. `minutes: 13` is within the 20%
`minutesMatchLength` allows of both the longest game and a full table. `quickMinutes` is 4, 6 and 7 for
three to five players, and null from six, where quick has nothing to take away. The laps are dealt at
setup, and a kick only removes that player's own remaining turns.

### Scoring (P4)

```
guesser = 500 + 50 × floor(10 × timeLeft / turnMs)         // 1,000 at the start, 500 at the end
drawer  = 250 × players who got it                         // 1,750 at a full table of eight
```

- `turnMs` is `inputMs(SKETCH_MS, ctx)`, kept in the state with the turn's start. Dividing by a fixed 75 s
  would pay an instant guess 1,250 at a relaxed pace.
- `timeLeft` is the turn's start plus `turnMs`, less `ctx.now`. It never reads the current deadline: a
  grace pull-in must not cost anyone points.
- A guess shows what it earned at once, but `addPoints` moves the totals only as `reveal` begins.
- No double points in the final round, unlike the other scored games. The last turn has one drawer, so
  `roundMultiplier` would pay that player double and nobody else for drawing. Doubling the last lap
  would double the whole game from six players up.
- Steps of 50 keep the numbers readable and make a fraction of a second rarely matter.
- Nobody gets it: no points for anyone, and no penalty.
- The drawer cannot guess on their own turn, and everyone draws equally often, so the drawer's
  points even out.

## Matching a guess (P3)

What `answersMatch` (`packages/sdk/src/text.ts`) already does: case, Unicode form, punctuation and
hyphens, a leading "a", "an" or "the", niqqud, apostrophes, geresh and gershayim, and the Hebrew ה at
the front of an answer on either side.

What it does not do, checked by running it on these pairs:

| Typed | Answer | Today | Proposed | Allowance |
| --- | --- | --- | --- | --- |
| hotdog | hot dog | no | yes | spaces are ignored |
| כדורפורח | כדור פורח | no | yes | spaces are ignored |
| שעונחול | שעון חול | no | yes | spaces, and ן counts as נ |
| עפרון | עיפרון | no | yes | an optional י |
| אפניים, אופנים | אופניים | no | yes | an optional ו or י |
| שיר | שור | no | no | swapping ו for י is a different word |
| ילד | לד | no | no | a ו or י at either end is never optional |
| baloon | balloon | no | no, but close | a typo |

The new function is `guessMatches(guess, answer)`, beside `answersMatch`, and `answersMatch` itself does
not change. Real or Nah and Doodle Bluff use it to refuse duplicates and the truth, where looser
matching would reject honest answers. The steps, on both sides:

1. `normalizeAnswer`, then fold ך ם ן ף ץ to כ מ נ פ צ, then remove spaces.
2. Equal: a match. The ה allowance stays as it is.
3. Otherwise it is a match when one side is the other plus extra ו or י, none of them first or last.

Step 3 inserts letters and never strips them. Stripping every ו and י would turn שיר and שור into the
same word. It still lets a few real pairs through, such as קר for קיר. That is harmless here: the
player is looking at a drawing of a wall.

A pack item can also list `accept` spellings ("TV" for "television"). They match by the same rule.

### Close guesses: what they show, and to whom

A wrong guess is **close** when, after the folding above, any of these is true:

- it is one typo away, in a word of five letters or more (Imposter's rule, moved to the SDK);
- it is an English singular or plural of the answer;
- it contains the whole answer (three letters or more), or shares a whole word of three letters or
  more with an answer of two or three words.

| Who | What they see |
| --- | --- |
| The player who typed it | "So close!", and their own text in "What you tried" |
| Everyone else: TV, drawer, other guessers | "So close!" beside that player's name. **Never the text** |

The text stays hidden because "balloon" on the TV gives most of "hot air balloon" away. An ordinary wrong
guess is shown to the room next to the player's name, because wrong guesses are half the fun. A right
guess shows "Got it" and the points, never the text.

"Contains the answer" can call a guess close when it isn't: "caterpillar" for "cat". Showing that text to the
room would be worse.

## Secrets

The answer is in exactly one place before `reveal`: the drawer's own `playerView`.

- `hostView` never holds it until `reveal`. In a phone-only room `hostView` is also every phone's
  `stage`, so this rule covers both.
- A guesser's view holds the word count, their own tries and the public state of the others. It does
  not hold the answer even after they get it right, and the text of a right guess is never stored.
- The canvas label on a guesser's screen says whose drawing it is, not what it shows.
- Ink cannot carry words. `strokeSchema` lets only numbers through, and the room sends its own turn id,
  not the phone's.
- A test builds every non-drawer view in `ready` and `sketch`, and fails if the answer or an `accept`
  spelling appears anywhere in the JSON. The safety suite (below) checks the same by changing the answer.

## Live drawing sync

### Why it cannot be a game action

A game action that changes state writes the snapshot and sends every socket its full view
(`RoomHub.apply`). An eight-player game would make about 1,600 of those: 1,600 × 9 views × roughly
3.6 KB ≈ 52 MB sent. That is what `plan/0003-doodle-bluff.md` meant by "a different transport".

### Decision: a separate message, not a view broadcast

"Ink" is its own message in `packages/protocol`. Like a reaction, the room relays it without touching
game state, so it makes no view, no snapshot and no alarm. Views still follow the
one-broadcast-per-change rule. That exception goes into `CLAUDE.md` when this is built.

```ts
// the drawer's phone -> room
{ t: "ink", id: string, keep: number, add: Stroke[] }                       // live; relayed to screens as it is
{ t: "ink-whole", id: string, from: number, add: Stroke[], last: boolean }  // the answer to an ask, in parts
// room -> screens: a first picture, or a repair
{ t: "ink-full", id, doodle: Doodle }
// room -> the drawer's phone: "send me your whole drawing; this is what I hold"
{ t: "ink-ask", id, doodle: Doodle | null }
```

- **One rule.** The receiver cuts its list to `keep` lines, then appends `add`. That covers a new line, a
  growing one, Undo and Clear (`keep: 0`). It is one pure function, `applyInk` in
  `packages/sdk/src/ink.ts`, used by the room and every screen. It answers null when `keep` is past the
  end of the list, or `chunkFits` says the caps (64 lines, 1,200 points) would break.
- **The line being drawn is an ordinary `Stroke`.** Every 250 ms the phone runs the pad's own
  `finalizeStrokes` on the line so far and sends from the first stroke that differs from what it last
  sent. So a live line has a finished line's schema and limits, a long one becomes several strokes while
  the pen is still down, and lifting the pen is no special case. `DoodlePad` gets one optional prop,
  `onLive`, which the other drawing games do not pass.
- **Size.** `splitStrokes` (`packages/ui/src/doodle/upload.ts`), given the empty message's length, keeps every
  message under `MAX_MESSAGE_LENGTH`. The longest single stroke makes 1,490 characters. A bigger change
  leaves as several messages at once.
- **Parsing.** The protocol cannot import the SDK, so `add` crosses as JSON, like a game action's payload,
  and the hub parses it with `strokeSchema`.
- **`id`** is the game's start time and the turn number (`1766600000000:3`), so it never repeats in a room.

The game says who may draw through one optional method on `GameDefinition`:
`ink?(state): { turn: number; drawerId: PlayerId; open: boolean } | null`. It is null in `ready`, open in
`sketch` and closed in `reveal`. RoomCore builds the id and puts it in every game view as `inkId`. Rules
never see a line, so they stay pure and small.

### Pace, and what happens when a frame is lost

The phone paces itself at one send every 250 ms. The room has no second limit: the budget every seat
already has (60 messages at once, then 15 a second, `message-budget.ts`) allows the short bursts a
strict 250 ms rule would drop.

The room keeps the current drawing in memory, with the socket it came from. It asks for the whole
drawing in three cases:

1. it holds none for this `id`: a new turn, or the room slept or restarted;
2. the drawer's newest socket is not the one it came from: a reconnect, a reload or a second tab;
3. it refused a frame from the drawer while `open`: over budget, malformed, or one `applyInk` cannot fit.

- While an ask is open the room ignores live frames, because the answer covers them. It asks again only
  if 2 s pass unanswered, checked on the next message, so there is no timer.
- The parts (at most five) are put together on the side, then replace the drawing in one step, and
  screens get the result as one `ink-full`. If nothing changed, usual after a blip, nothing is sent.
  **No screen goes blank for a resend.**
- Only the drawer's newest socket is heard. A live frame for another `id`, or after `open` ends, is
  dropped. An `ink-whole` counts only while an ask is open, in `reveal` too.

### How a screen gets the drawing

**Who.** Exactly the sockets whose view carries the stage, except the drawer's: the TV, every phone in a
phone-only room, and, in both kinds of room, a mid-game joiner once `reveal` opens the stage to them.
RoomCore answers this with `seesInk(caller)`. Other phones in a TV room say "Look up" and get none.

**When.** After every `state` it sends, the hub sends `ink-full` to each of those sockets that has not had
this drawing yet. That covers a reload, a reconnect and the late joiner. Live frames follow in order on
the same socket, so no sequence number is needed.

**In the UI.** `useRoomSocket` keeps the drawing beside its reactions, and `Host`, `Phone` and `Watch` get
it as one new prop in `packages/ui/src/game-ui.ts`:

```ts
interface InkFeed {
  read(): Doodle | null;                       // null unless it belongs to this view's inkId
  subscribe(onChange: () => void): () => void; // so a frame repaints the canvas, not the screen
  draw(strokes: readonly Stroke[]): void;      // the drawer's phone: paces, splits, answers asks
}
```

`LiveDoodleView` in `@opg/ui` reads it and plays each change out over the next 250 ms. Because `read`
checks the id, the last turn's drawing cannot appear in a new one. Previews pass a still feed.

### The interval, with sizes

Measured with the pad's own `finalizeStrokes` and `splitStrokes` on a synthetic drawing: 25 lines of 1.8 s
each (45 s of ink in a 75 s turn), pointer at 120 Hz. At 60 and 240 Hz the averages are within 5% of these.

| Interval | Frames a turn | Average frame | Largest frame | A turn, one receiver | Feels like |
| --- | --- | --- | --- | --- | --- |
| 100 ms | 450 | 159 B | 254 B | 70 KB | smooth, but 10 of the seat's 15 messages a second |
| **250 ms** | **200** | **170 B** | **254 B** | **33 KB** | about half a second behind the pen |
| 500 ms | 100 | 177 B | 254 B | 17 KB | the line arrives in lumps |

**Proposed: 250 ms.** Sending the growing line again each time costs about twice the bytes of sending only
its new points. It removes a second kind of line, with its own limits, checks and repairs. A turn sends
33 KB with a TV and about 230 KB in a full phone-only room, 1.8 MB over eight turns; one Doodle Bluff
game sends about 7.6 MB. `ink-full` is about 4 KB for this drawing and 15 KB at the caps. One dense line for
the whole turn, the heaviest case measured, is about 540 messages, each under 3 KB.

### What it costs

Prices are from Cloudflare's [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
read on 2026-12-25. Each is rounded up to a whole million before it is billed:

- Requests: $0.15 per million after 1 million a month. 20 incoming WebSocket messages count as one, and
  outgoing ones are free.
- Duration: $12.50 per million GB-s after 400,000 a month. An object that is idle and *able* to hibernate
  is not billed, even before it sleeps.
- Rows written: $1.00 per million after 50 million a month. Ink writes none. A guess writes one (the
  snapshot; the alarm is written only when the next wake moves), and a phase change two.

Assumed: 200 ink frames a turn, eight guesses per guesser per turn, one ask a turn, and 10 ms per message,
the figure in Cloudflare's own example. The guess count is an estimate.

| Per game | 8 players, 8 turns | 5 players, 10 turns | 5 players, pen never lifts | 5 players, as fast as allowed |
| --- | --- | --- | --- | --- |
| Ink messages in | 1,608 | 2,010 | 5,410 | 11,850 |
| Guesses in | 448 | 320 | 320 | 320 |
| Requests billed (÷ 20, plus joins and alarms) | 136 | 152 | 322 | 644 |
| Rows written | about 500 | about 380 | about 380 | about 380 |
| Duration at 10 ms a message | 2.7 GB-s | 3.0 GB-s | 7.4 GB-s | 15.6 GB-s |
| **A month at 9,000 games** | **$0.15** | **$0.15** | **$0.30** | **$0.75** |

9,000 games is the platform's cap of 150 rooms a day with two games each, all Quick Sketch. "As fast as
allowed" spends the whole budget, 60 + 15 × 75 messages a turn. At a relaxed pace that is 17,475 a game and
**$1.20 a month, the worst case**, under the $5 to $10 target. Rows and duration stay inside the free
amounts throughout. (A script that ignores the budget is refused, but Cloudflare still counts what it
sends, as in any game.)

The earlier estimate, $12.50, assumed an object that can never sleep. That is the price of a mistake, since
the first GB-s past 400,000 bills a whole million. Two rules keep it away, and slice 1 checks both:
nothing on the server uses `setTimeout`, which would stop the object hibernating, and a message takes well
under 160 ms to handle, where the first column would start to bill.

A self-hoster on the free plan hits 100,000 rows a day first, at about 200 games.

### What is kept, and what that gives up

**Ink is never stored.** The drawer's phone holds the drawing, in memory and in `sessionStorage`
(`writeDoodleMirror`, `restoreDoodleMirror`, keyed by `inkId`), and the room can always ask for it. So there
is nothing to clear, to match to a turn, or to load when the room wakes. Turn, scores and tries are in
the room snapshot, as in every game. Nothing goes to D1.

- **The drawer's phone drops.** Ink skips the queue `useRoomSocket` keeps for a closed socket. On return
  the room asks, and the phone sends everything. With no copy of its own (a new tab), it starts from
  the drawing in the ask.
- **The room restarts or sleeps, or a screen drops.** Open screens keep their picture until the next
  `ink-full`.

**What this gives up:** a screen *reloaded* after a restart, while the drawer is also away, shows empty paper
until they return or the turn ends. Storing the drawing would fix only that, for one more storage key,
about 250 rows a game, and rules for clearing it.

## State and views

```ts
interface Guesser { status: "guessing" | "close" | "got-it"; lastGuess: string | null; tries: Try[]; points: number }
```

- `lastGuess` is the last text the room may see, and is null after a close guess. Only the last one is kept, so
  the view stays small and the list never scrolls.
- `tries` is the player's own last three, with "Not it" or "So close!". It is only in their own view.
- One accepted guess per player every 700 ms; the phone's button rests for a second. A guess inside
  that gap returns the same state, so it costs no write and no broadcast.
- A guess is cleaned and cut at 30 characters. An empty one, or a repeat of the last, changes nothing.
- A guess is `{ type: "guess", turn, text }`. Without the turn, one held by a dropped phone could land in
  the next turn.
- `usedContentIds` returns every answer dealt, so a room doesn't repeat them.
- Awards: `quick-eye` (fastest right guess), and with `topAward`, `clear-hand` (most right guesses on your
  drawings) and `so-close` (most close guesses).

## The safety suite

`games/quick-sketch/src/fixtures/safety.ts` gives the shared suite (#253) its `GameSafety` entry:

| Field | Value |
| --- | --- |
| `phases` | `ready`, `sketch`, `reveal` |
| `actions` | `guess: "open"`: a wrong guess is public at once. The two texts that aren't are covered below and in Secrets |
| `dealt` | The answer and its `accept` list, swapped for one with as many words (the drawer may know it; nobody's secret in `reveal`). The answers still to come (nobody). The text of a close guess (its writer) |
| `points` | What this phone earned, in `reveal`; null before |

`heaviest` and `waitsInFull` are not needed. The suite itself needs three small additions:

- **A bot that can be right.** Bots see only their own view, which never holds the answer, so none would
  score. An optional `move(state, playerId, rng)` in the entry stands in for the game's `bot`, and sends
  wrong, close and right guesses.
- **Drawing counts as something to do.** The drawer's bot sends no action, so the suite would call them idle
  and fail the grace when they drop. `drops.ts` treats the player `ink` names as busy while it is `open`.
- **A rule for ink**, for any game with `ink`: at every moment `seesInk` is true only for a screen that holds
  the stage and never for the drawer, who is a player in the game. A restored room answers the same.
  `inkId` is in the views, so the secrecy and restart rules already compare it.

The suite drives RoomCore, so `apps/worker/src/room-hub.ink.test.ts` tests the messages themselves:

- Ink from anyone but the drawer, for another turn, or after the close reaches nobody. Only `seesInk`
  sockets get any, and a late joiner gets the picture at the reveal and not before.
- A lost frame, a blip and a second tab end with the same drawing on every screen, never an empty one.
- After `restartHub` and after `wakeHub` the drawing comes back from the phone, and the last turn's never does.
- A drawing at its caps fits.

## Content (P2)

New kind `sketch-answers`, in `packs/quick-sketch/`:

```json
{ "id": "hot-air-balloon", "answer": "hot air balloon", "accept": ["air balloon"] }
```

- One to three words, at most 24 characters, drawable without letters. `accept` is optional.
- Validation: no two answers in a pack may match each other by `guessMatches`, and no `accept` may
  match another item's answer. `scripts/pack-rules.mjs` keeps a tested copy of the function, as it does for
  `normalizeAnswer`.
- `itemsNeeded` is the number of turns, so at most 10, with `requiresAllItems`: a short game would not give
  everyone the same number of drawings. Starter packs should hold 40 or more, in English and in
  Hebrew. Hebrew answers are written for Hebrew, not translated.
- CC0-1.0, original lists. No list is copied from another game.

These packs, and the D1 seed, come with the build and are not part of this change.

## Notes on the designs

- **The keyboard.** In a phone-only room the drawing, the guess box and the reply line must all sit above the open
  keyboard. The keyboard designs fit them in about 470px at 390 wide and 445px at 360 wide. The build sizes the canvas from
  `visualViewport`, shrinking to 200px before anything else gives way. A browser's address bar takes more, so this
  needs a real iPhone and a real Android phone before it ships.
- **The guess box keeps focus** after a guess, so the keyboard never closes mid-race.
- **The drawer's list** in a phone-only room shows as many rows as fit under a pad of at least 296px, and
  the newest guesses win (`PhoneNoTvQuickSketchDraw360`).
- **Hebrew is gender-neutral** (`CODING_STANDARDS.md`): the designs speak to players in noun phrases and
  infinitives, never in a gendered verb. Undo and Clear are the shared pad's own labels, from the `kit` dictionary.
- **Nothing is colour alone.** "Got it" has a tick, "So close!" has a target, and both have words.
- **The pen mark** at the end of the live line shows the drawing is still moving. With reduced motion
  each batch appears at once.
- **Screen readers.** Guess results are a polite live region. The drawing itself cannot be described
  without giving the answer away, so a player who cannot see it can draw but not guess. That is a real limit of
  this game.

## Build order

1. Ink: the protocol messages, `applyInk`, `ink` and `seesInk` in RoomCore, the hub relay with its tests,
   `onLive`, `InkFeed` and `LiveDoodleView`, and a live pad behind `/dev`. Measure latency, bytes and
   milliseconds per message on a deployed Worker, and check that the room still sleeps, before going on.
2. `guessMatches` and "close" in the SDK, with the table above as its tests.
3. The content kind, its validation, and English and Hebrew starter packs.
4. The three safety suite additions, each with a planted mistake it catches (`safety.test.ts`).
5. `games/quick-sketch/`: rules, views, bots, its safety entry, the secrecy test, playthroughs at 3, 5 and 8
   players, and scoring at both paces.
6. The screens, `Watch`, previews and copy in both languages; then point each `design/canvas.json` entry at
   its preview. A browser test with two phones and a TV covers the live drawing, a reload and a late joiner.

## Edge cases

- **The drawer is kicked.** The turn goes straight to `reveal`. Points already won stay.
- **A guesser is kicked.** They leave the count, which may end the turn.
- **The drawer draws nothing.** The turn runs out and nobody scores.
- **The drawer writes the answer.** Nothing detects it. The room can see it happen, and the VIP can Skip.
- **Two right guesses in the same moment.** The room takes them in arrival order. Both usually earn the
  same points.
- **A line half drawn at the deadline.** It is a stroke like any other, so it stays through `reveal`, up to
  the last 250 ms. A screen that reconnects then gets it too.
- **Someone joins mid-game.** They wait for the next game, as everywhere else. At each `reveal` they see the
  answer with its drawing.
- **Fewer than three players left.** The room ends the game, as today.
