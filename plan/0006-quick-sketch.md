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

## Rules

### A turn

| Phase | Length | Drawer's phone | Guessers' phones | TV |
| --- | --- | --- | --- | --- |
| `ready` | `READY_MS` = 5 s | The secret answer (`PhoneQuickSketchReadyDrawer`) | Who draws, and how to play (`PhoneQuickSketchReady`) | Who draws, and the order (`TVQuickSketchReady`) |
| `sketch` | `SKETCH_MS` = 75 s | The answer, the pad, how many got it (`PhoneQuickSketchDraw`) | The guess box and their own last guesses (`PhoneQuickSketchGuess`, `…Close`, `…GotIt`) | The live drawing, and each guesser's state (`TVQuickSketchDraw`) |
| `reveal` | `REVEAL_MS` = 8 s | What the drawing earned (`…RevealDrawer`) | What they earned (`…Reveal`) | The answer, who got it, standings (`TVQuickSketchReveal`, `…RevealNobody`) |

In a phone-only room the same phases use the `PhoneNoTv…` designs. The final scores use the platform's
existing screens.

- `sketch` ends early once every connected guesser has it. If only disconnected guessers are
  missing, the deadline is pulled in with `pullInDeadline`, as in the other games.
- A guesser who has it cannot guess again that turn, so nobody can type the answer into the room's
  list.
- The only hint is the number of words. A letter count would mislead in Hebrew, where ו and י are
  optional. The drawer cannot swap the answer in version one; the VIP's Skip covers a bad one.
- There is no end-of-game gallery. A drawing is gone when the next turn starts.

### How many turns

Everyone draws the same number of times: `lapsFor(n) = max(1, floor(10 / n))`. One full turn is
5 + 75 + 8 = 88 s.

| Players | Laps | Turns | Longest game |
| --- | --- | --- | --- |
| 3 | 3 | 9 | 13.2 min |
| 4 | 2 | 8 | 11.7 min |
| 5 | 2 | 10 | 14.7 min |
| 6 | 1 | 6 | 8.8 min |
| 7 | 1 | 7 | 10.3 min |
| 8 | 1 | 8 | 11.7 min |

Most turns should end before the clock, so real games run shorter. `minutes: 13` is within the 20%
`minutesMatchLength` allows of both the longest game and a full table. The laps are dealt at setup, and
a kick only removes that player's own remaining turns.

### Scoring (P4)

```
guesser = 500 + 50 × floor(10 × timeLeft / SKETCH_MS)      // 1,000 at the start, 500 at the end
drawer  = 250 × players who got it                         // 1,750 at a full table of eight
```

- `timeLeft` comes from `ctx.now` and the turn's own start, never from the current deadline. A grace
  pull-in must not cost anyone points.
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
  not hold the answer even after they get it right.
- Drawing frames carry a turn id and lines, never words.
- The canvas label on a guesser's screen says whose drawing it is, not what it shows.
- A test builds every non-drawer view in `ready` and `sketch`, and the ink frames, and fails if the
  answer or an `accept` spelling appears anywhere in the JSON.

## Live drawing sync

### Why it cannot be a game action

A game action that changes state writes the whole snapshot, books the alarm (a second billed row),
and sends every socket its full view (`RoomHub.apply`). At four frames a second, an eight-player game would make about
1,600 of those: 3,200 rows written, and 1,600 × 9 views × roughly 3.6 KB ≈ 52 MB sent. That is what
`plan/0003-doodle-bluff.md` meant by "a different transport".

### Decision: a separate message, not a view broadcast

"Ink" is its own message in `packages/protocol`. The room relays it without touching game state, so
it makes no view, no snapshot and no alarm. Views still follow the one-broadcast-per-change rule.
Ink gets its own budget: **at most one frame every 250 ms, from one player, while one drawing is open.** That exception
goes into `CLAUDE.md` when this is built.

```ts
// phone -> room
{ t: "ink", id: string, keep: number, add?: Stroke[], tail?: { c: InkIndex, at: number, p: number[] } }
// room -> screens: the same frame, relayed
{ t: "ink", id, keep, add?, tail? }
// room -> one screen that just connected
{ t: "ink-full", id, doodle: Doodle, tail: { c, p } | null }
// room -> the drawer's phone, when a frame does not fit what the room holds
{ t: "ink-resync", id }
```

- `id` is the turn (`t3`). A frame for any other turn is dropped.
- `keep` is how many finished lines the frame builds on. The receiver cuts its list to `keep`, then
  appends `add`. One rule covers a new line, Undo (`keep` one lower) and Clear (`keep: 0`). Applying
  the same frame twice changes nothing.
- `tail` is the line still being drawn. `at` is the index of its first point, so points append only
  when they fit. Sending `at: 0` starts the line again.
- When the pen lifts, the finished, simplified `Stroke` goes in `add` and replaces the tail. That
  sends the line twice, but every screen then holds exactly what the drawer's pad holds.
- `keep` above the list's length, or `at` that doesn't match, means something was missed. The room answers
  `ink-resync` and the phone sends its whole drawing from `keep: 0`, split by the existing
  `splitStrokes` rule (`@opg/ui`).

The fold is one pure function, `applyInk`, in `packages/sdk/src/ink.ts`. The room and every screen use
it. The existing caps (64 lines, 1,200 points) apply to the result.

The game says who may draw through one new optional method on `GameDefinition`:
`ink?(state): { id: string; drawerId: PlayerId; open: boolean } | null`. The hub drops ink from anyone
else, and from anyone while `open` is false. Rules never see a line, so they stay pure and small.

### Batching interval, with sizes

Measured with the pad's own `simplifyStroke`, `deltaEncode` and `finalizeStrokes` on a synthetic
drawing: 25 lines of 1.8 s each (45 s of ink in a 75 s turn), pointer at 120 Hz. At 60 and 240 Hz the
averages are within 10% of these.

| Interval | Frames a turn | Average frame | Largest frame | A turn, one receiver | Feels like |
| --- | --- | --- | --- | --- | --- |
| 100 ms | 450 | 73 B | 213 B | 33 KB | smooth, but 10 of the socket's 15 frames a second |
| **250 ms** | **200** | **86 B** | **213 B** | **17 KB** | about half a second behind the pen |
| 500 ms | 100 | 108 B | 213 B | 11 KB | the line arrives in lumps |

**Proposed: 250 ms.** Receivers play each batch out over the next 250 ms, so the line flows
instead of jumping. It also leaves room in the socket's message budget (60 at once, 15 a second,
`apps/worker/src/message-budget.ts`).

Against the 4,096-character cap (`MAX_MESSAGE_LENGTH`): a frame holds at most 128 tail points. With every number at
its longest that is 1,597 characters, and a single finished line at its cap is 1,607. More than one finished
line in a frame goes through `splitStrokes`, which measures. The cap does not move. `ink-full` is
about 3.2 KB for this drawing and about 9.2 KB at the caps (plan 0003's measurement). It travels from the room to a screen, where the
cap does not apply.

### Who receives it

- A room with a shared screen: the TV only. Phones say "Look up" and get no ink.
- A phone-only room: every player in the game except the drawer, so at most seven phones.

Room total: about 17 KB a turn with a TV, and about 120 KB a turn in a full phone-only room, or 1 MB over
eight turns. One Doodle Bluff game sends about 7.6 MB.

### Messages in a game, and what they cost

Prices are from Cloudflare's [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
read on 2026-12-22:

- Incoming WebSocket messages bill at 20 to 1 request. $0.15 per million requests after 1 million a month.
- Outgoing WebSocket messages are free.
- Duration is $12.50 per million GB-s after 400,000 a month. An object that is idle and able to
  hibernate is not billed for duration.
- SQLite rows written are $1.00 per million after 50 million a month. Each `setAlarm` is one row.

Assumed: 200 ink frames a turn (above) and eight guesses per guesser per turn. The guess count is an estimate.

| Per game | 8 players, 8 turns | 5 players, 10 turns | Pen never lifts, 10 turns |
| --- | --- | --- | --- |
| Ink frames in | 1,600 | 2,000 | 3,000 |
| Guesses in | 448 | 320 | 320 |
| Requests billed (÷ 20) | 102 | 116 | 166 |
| Rows written: ink (one per finished line) | 200 | 250 | 250 |
| Rows written: guesses (snapshot and alarm) | 896 | 640 | 640 |
| Duration if the object never slept | 90 GB-s | 113 GB-s | 113 GB-s |

At the platform's cap of 150 rooms a day, with two eight-player games each, that is 9,000 games a month:

- **Requests:** 0.92 million, inside the included million on their own. With other traffic, $0.15 more.
- **Rows:** about 10 million of the 50 million included.
- **Duration:** at most 0.81 million GB-s, which bills $12.50 after rounding up. This is the same
  worst case `intent/0001-platform-mvp.md` already accepts for any game, and live sync cannot go past it. If each message takes
  10 ms, the figure Cloudflare's own example uses, it is about 24,000 GB-s and free.

So live sync adds cents at most. The batching interval is chosen by feel and the socket's budget, not
by price. A self-hoster on the free plan hits 100,000 rows a day first, at about 90 games.

**To keep it that cheap:** the hub handles ink outside `apply()`, so it books no alarm, and nothing on
the server uses `setTimeout`, which would stop the object sleeping between messages. The first slice
measures real milliseconds per ink frame before the rest is built.

### What is kept, and what isn't

| | Where | Lives until |
| --- | --- | --- |
| Finished lines of the current drawing | Its own storage key, `ink`, written when a line is finished, undone or cleared | The next turn overwrites it. The end of the game, or the idle sweep's `deleteAll()`, removes it |
| The line being drawn now | Memory only | The pen lifts, or the object sleeps or restarts |
| Turn, scores, each guesser's state, tries | The room snapshot, as in every game | The game ends |
| Anything in D1 | Nothing | n/a |

The separate key matters twice. A guess does not rewrite the drawing, and a finished line does not rewrite
the room. A drawing at the caps is about 9 KB. Cloudflare's limit is now 8 MB for a key and its value.

### Coming back after a drop

- **A TV or a guesser's phone** gets its `state` as today, then one `ink-full`. It paints that at once,
  without replaying it, and carries on with live frames. WebSocket messages arrive in order on one
  connection, so no sequence number is needed.
- **The drawer's phone** is the source of truth. The pad mirrors to `sessionStorage`, as in Sketch
  Phone. On reconnect it sends the whole drawing from `keep: 0`. After a reload with no mirror, it
  starts from `ink-full`.
- **Ink is never queued while offline.** `useRoomSocket` holds one message per kind for a closed socket,
  and an old frame would only cause a resync. Ink skips that queue.
- **The room restarts or sleeps mid-turn.** A deploy drops every socket, and an object may sleep after ten quiet
  seconds. Finished lines come back from the `ink` key. The half-drawn line is lost from the room's memory, the
  next `tail` doesn't fit, and `ink-resync` repairs it. This needs a `restartHub` test
  (`CODING_STANDARDS.md`, "Room state survives a restart").
- **The drawer stays away.** Nobody else can draw, so the deadline is pulled in to the left-player
  grace, and restored if they return. Guesses still count meanwhile.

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
- `usedContentIds` returns every answer dealt, so a room doesn't repeat them.
- Awards: `quick-eye` (fastest right guess), `clear-hand` (most right guesses on your drawings) and
  `so-close` (most close guesses).

## Content (P2)

New kind `sketch-answers`, in `packs/quick-sketch/`:

```json
{ "id": "hot-air-balloon", "answer": "hot air balloon", "accept": ["air balloon"] }
```

- One to three words, at most 24 characters, drawable without letters. `accept` is optional.
- Validation: no two answers in a pack may match each other by `guessMatches`, and no `accept` may
  match another item's answer.
- `itemsNeeded` is the number of turns, so at most 10. Starter packs should hold 40 or more, in English and in
  Hebrew. Hebrew answers are written for Hebrew, not translated.
- CC0-1.0, original lists. No list is copied from another game.

These packs, and the D1 seed, come with the build and are not part of this change.

## Notes on the designs

- **The keyboard.** In a phone-only room the drawing, the guess box and the reply line must all sit above the open
  keyboard. The keyboard designs fit them in about 470px at 390 wide and 445px at 360 wide. The build sizes the canvas from
  `visualViewport`, shrinking to 200px before anything else gives way. A browser's address bar takes more, so this
  needs a real iPhone and a real Android phone before it ships.
- **The guess box keeps focus** after a guess, so the keyboard never closes mid-race.
- **The drawer's toolbar is docked.** The pens, Undo and Clear sit in an opaque bar at the bottom of the screen, as in
  Sketch Phone (`controlsSlot` on the shared `DoodlePad`). How many got it, and the drawer's list, go between the pad and the bar.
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

1. Ink: the protocol messages, `applyInk`, the hub relay, storage and restart tests, and a live pad behind
   `/dev`. Measure latency, bytes and milliseconds per frame.
2. `guessMatches` and "close" in the SDK, with the table above as its tests.
3. The content kind, its validation, and English and Hebrew starter packs.
4. `games/quick-sketch/`: rules, views, bots, the secrecy test, playthroughs at 3, 5 and 8 players.
5. The screens, previews and copy in both languages; then point each `design/canvas.json` entry at its
   preview. A browser test with two phones and a TV covers the live drawing.

## Edge cases

- **The drawer is kicked.** The turn goes straight to `reveal`. Points already won stay.
- **A guesser is kicked.** They leave the count, which may end the turn.
- **The drawer draws nothing.** The turn runs out and nobody scores.
- **The drawer writes the answer.** Nothing detects it. The room can see it happen, and the VIP can Skip.
- **Two right guesses in the same moment.** The room takes them in arrival order. Both usually earn the
  same points.
- **A line half drawn at the deadline.** Screens keep showing it through `reveal`. A screen that
  reconnects during those eight seconds doesn't get it.
- **Someone joins mid-game.** They wait for the next game, as everywhere else, and get no ink.
- **Fewer than three players left.** The room ends the game, as today.
