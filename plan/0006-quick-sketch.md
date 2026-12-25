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
| העפרון | עיפרון | no | yes | an optional י, after the ה |
| שיר | שור | no | no | swapping ו for י is a different word |
| ילד | לד | no | no | a ו or י at either end is never optional |
| baloon | balloon | no | no, but close | a typo |

The new function is `guessMatches(guess, answer)`, beside `answersMatch`, and `answersMatch` itself does
not change. Real or Nah and Doodle Bluff use it to refuse duplicates and the truth, where looser
matching would reject honest answers. The steps, on both sides:

1. **Fold:** `normalizeAnswer`, then ך ם ן ף ץ become כ מ נ פ צ. Then remove spaces.
2. Equal, or one side is the other plus extra ו or י, none of them first or last: a match.
3. Otherwise try step 2 again with a leading ה dropped from one side, as `answersMatch` does.

Step 2 inserts letters and never strips them. Stripping every ו and י would turn שיר and שור into the
same word. It still lets a few real pairs through, such as קר for קיר. That is harmless here: the
player is looking at a drawing of a wall.

A pack item can also list `accept` spellings ("TV" for "television"). They match by the same rule.

### Close guesses: what they show, and to whom

A wrong guess is **close** when either test passes against the answer *or any `accept` spelling*. Two texts
are *alike* when they match by the rule above, are an English singular and plural, or are one typo apart
with five letters or more in both (Imposter's rules, moved to the SDK).

- **Whole guess, spaces removed:** it is alike, or contains the whole spelling (three letters or more).
- **Word by word, folded with the spaces kept:** a word of the guess is alike a word of the spelling,
  both of three letters or more.

So "baloon" is close for "hot air balloon", and "cooch" for "sofa" when it accepts "couch". Both would
otherwise be shown on the TV.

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
- A test builds every non-drawer view in `ready` and in `sketch`: before any guess, after a right one and
  after a close one. It fails if the answer or an `accept` spelling is anywhere in the JSON, or the close
  text is in any view but its writer's. The safety suite (below) checks the same by changing the answer.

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
// the drawer's phone -> room. `more`: the rest of this change follows
{ t: "ink", id: string, keep: number, add: Stroke[], more?: true }
// room -> screens: one whole change, or the whole drawing
{ t: "ink", id, keep, add }
{ t: "ink-full", id, doodle: Doodle }
// room -> the drawer's phone: "send me your whole drawing; this is what I hold"
{ t: "ink-ask", id, doodle: Doodle | null }
```

- **Applying a change.** The receiver cuts its list to `keep` lines, then appends `add`. That covers a new line, a
  growing one, Undo and Clear (`keep: 0`). It is one pure function, `applyInk` in
  `packages/sdk/src/ink.ts`, used by the room and every screen. It answers null when `keep` is past the
  end of the list, or `chunkFits` says the caps (64 lines, 1,200 points) would break.
- **The line being drawn is an ordinary `Stroke`.** Every 250 ms the phone runs the pad's own
  `finalizeStrokes` on the line so far and sends from the first stroke that differs from what it last
  sent. So a live line has a finished line's schema and limits, and a long one becomes several strokes
  while the pen is down. `DoodlePad` gets one optional prop, `onLive`; other games do not pass it.
- **Size.** `splitStrokes` (`packages/ui/src/doodle/upload.ts`), given the empty message's length, keeps every
  message under `MAX_MESSAGE_LENGTH`. The longest single stroke makes 1,490 characters. A bigger change
  leaves as several messages, all but the last marked `more`. The room puts them together on the side and
  acts once. The caps in `applyInk` are the only limit on how many there are.
- **Parsing.** The protocol cannot import the SDK, so `add` crosses as JSON, like a game action's payload,
  and the hub parses it with `strokeSchema`.
- **`id`** is the game's start time and the turn number (`1766600000000:3`), so it never repeats in a room.

The game says who may draw through one optional method on `GameDefinition`:
`ink?(state): { turn: number; drawerId: PlayerId; open: boolean } | null`. It is null in `ready`, open in
`sketch` and closed in `reveal`. RoomCore builds the id and puts it in every game view as `inkId`. Rules
never see a line, so they stay pure and small.

### One rule: in step, or the whole drawing

Two kinds of link carry ink: the drawer's phone to the room, and the room to each screen. A link is *in step*
when both ends hold the same drawing for the current `id`. In step, only changes travel. Otherwise the
whole drawing does. One function in the hub, `settle()`, runs after every message, close and alarm:

1. If the room is not in step with the drawer's newest socket, it sends that socket an `ink-ask`, unless in
   the last 2 s it asked *that socket* or got part of its answer. There is no timer.
2. If the room holds the drawing, every screen that should see it and is not in step gets `ink-full`.

- **Room and phone.** They start out of step for each new `id`, each new drawer's socket, and each time the
  room wakes, since the drawing is only in memory. A frame the room refuses (over budget, malformed, or one
  `applyInk` cannot fit) puts them out of step again.
- **The phone sends nothing until asked**, on each socket and for each turn. It answers with a change that starts
  at `keep: 0`, which fits whatever the room holds. Out of step, the room takes nothing else.
- **The room keeps its old drawing until the answer is complete**, then swaps it in one step. If the two are
  the same, usual after a blip, screens hear nothing. If not, they are out of step and get `ink-full`.
- Only the drawer's newest socket is heard, and after `open` ends only an answer to an ask.
- Ink is handled before `resumeIfNeeded()`, as a reaction is, so a frame that wakes the room writes nothing.

Each turn starts with one ask, sent right after the turn's first `state` and before any stroke, so the room
never has to tell a new turn from a wake. The phone paces itself at one send every 250 ms. The room adds no
limit of its own: every seat's budget (60 messages at once, then 15 a second, `message-budget.ts`) allows
the bursts a strict one would drop.

The test cases, for `apps/worker/src/room-hub.ink.test.ts`. A throwaway model of the rule passed 8,000 random
runs of drops, reloads, sleeps, restarts and lost frames, with the same drawing on every screen at the end.

| Case | What must happen |
| --- | --- |
| The drawer blips and drew nothing meanwhile | Screens are sent nothing |
| The drawer blips and drew, undid or cleared | One `ink-full`, with no empty one before it |
| The drawer reconnects again while an ask is open | The new socket is asked at once |
| The drawer reloads, or opens a new tab with no copy | The pad opens with the drawing, and the next stroke adds to it |
| A frame is refused, or an answer stops halfway | Asked again, and every screen ends the same |
| The room slept in `sketch`, or in a 14 s relaxed `reveal`, then a TV reloads or a late joiner arrives | The phone is asked, and the screen gets the picture |
| The room restarts mid-turn (`restartHub`) or wakes (`wakeHub`) | The drawing comes back from the phone, never the last turn's |
| Someone joined mid-game, in both kinds of room | The picture at `reveal`, nothing before |
| A drawing within the caps that splits into six messages | Taken whole |
| Ink from anyone else, for another turn, or after the close | Reaches nobody |
| An ink frame is what wakes the room | No storage write |

### How a screen gets the drawing

**Who.** Exactly the sockets whose view carries the stage, except the drawer's: the TV, every phone in a
phone-only room, and, in both kinds of room, a mid-game joiner once `reveal` opens the stage to them.
RoomCore answers this with `seesInk(caller)`. Other phones in a TV room say "Look up" and get none.

**When.** `settle()` decides, as above. Live changes follow `ink-full` in order on the same socket, so no
sequence number is needed.

**In the UI.** `useRoomSocket` keeps the drawing beside its reactions, and `Host`, `Phone` and `Watch` get
it as one new prop in `packages/ui/src/game-ui.ts`:

```ts
interface InkFeed {
  read(): Doodle | null;                       // null unless it belongs to this view's inkId
  subscribe(onChange: () => void): () => void; // so a frame repaints the canvas, not the screen
  draw(strokes: readonly Stroke[]): void;      // the drawer's phone: paces, splits, answers asks in any phase
}
```

`LiveDoodleView` in `@opg/ui` reads it and plays each change out over the next 250 ms. Because `read`
checks the id, the last turn's drawing cannot appear in a new one. Previews pass a still feed.

**The drawer's pad** reads its starting drawing only when it mounts, so it mounts (keyed by `inkId`) once `read()`
has one, on the first ask. That is the phone's own copy, or the one in the ask, or an empty one.

### The interval, with sizes

Measured with the pad's own `finalizeStrokes` and `splitStrokes` on a synthetic drawing: 25 lines of 1.8 s
each (45 s of ink in a 75 s turn), pointer at 120 Hz. At 60 and 240 Hz the averages are within 5% of these.

| Interval | Frames a turn | Average frame | Largest frame | A turn, one receiver | Feels like |
| --- | --- | --- | --- | --- | --- |
| 100 ms | 450 | 159 B | 254 B | 70 KB | smooth, but 10 of the seat's 15 messages a second |
| **250 ms** | **200** | **170 B** | **254 B** | **33 KB** | about half a second behind the pen |
| 500 ms | 100 | 177 B | 254 B | 17 KB | the line arrives in lumps |

**Proposed: 250 ms.** Sending the growing line again each time costs about twice the bytes of only its new
points, but avoids a second kind of line. A full phone-only room sends about 230 KB a turn, 1.8 MB over
eight turns; one Doodle Bluff game sends about 7.6 MB. `ink-full` is about 4 KB for this drawing and 15 KB at
the caps. One dense line for the whole turn, the heaviest case measured, is about 540 messages, each under
3 KB.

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

9,000 games is the cap of 150 rooms a day with two games each. "As fast as allowed" is 60 + 15 × 75 messages
a turn. At a relaxed pace that is 17,475 a game and **$1.20 a month, the worst case**, on top of the $5 Workers
plan and under the $5 to $10 target. Rows and duration stay inside the free amounts throughout. (Cloudflare also counts what a script sends past the budget, as in any game.)

The earlier estimate, $12.50, assumed an object that can never sleep. It is still what the first GB-s past
400,000 costs, since that bills a whole million. Nothing on the server may use `setTimeout`, which would
stop the object hibernating. And the time per message has a limit: about **160 ms** in the first column, but
only **19.5 ms** in the worst case, twice the 10 ms assumed. Slice 1 measures it.

A self-hoster on the free plan hits 100,000 rows a day first, at about 200 games.

### What is kept, and what that gives up

**Ink is never stored.** The drawer's phone holds the drawing, in memory and in `sessionStorage`
(`writeDoodleMirror` and `readDoodleMirror`, keyed by `inkId`), and the room can always ask for it. So there is
nothing to clear, to match to a turn, or to load when the room wakes. Ink also skips the queue `useRoomSocket`
keeps for a closed socket. Turn, scores and tries are in the room snapshot, as in every game. Nothing goes to D1.

**What this gives up:** if the room sleeps or restarts, a screen reloaded while the drawer is away shows empty
paper until they return or the turn ends. A drawer who comes back in a new tab just then starts from empty
paper. Storing the drawing would fix only that, for one more storage key, about 250 rows a game, and rules
for clearing it.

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
  score. An optional `move(state, playerId, rng)` in the entry stands in for the game's `bot`: a wrong guess,
  a close one, then the right one. The suite's clock moves 250 ms a step, so the 700 ms gap passes.
- **Drawing counts as something to do.** The drawer's bot sends no action, so the suite would call them idle
  and fail the grace when they drop. `drops.ts` treats the player `ink` names as busy while it is `open`.
- **A rule for ink**, for any game with `ink`: at every moment `seesInk` is true only for a screen that holds
  the stage and never for the drawer, who is a player in the game. A restored room answers the same.
  `inkId` is in the views, so the secrecy and restart rules already compare it.

The game's own `bot` makes one guess a turn, then waits. `BotPlaythrough` moves its clock only when no bot has
a move, so one that kept guessing would be refused by the gap until the run gave up. The suite drives
RoomCore, so the messages themselves are tested in the hub, by the cases under "One rule".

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

1. Ink: the protocol messages, `applyInk`, `ink` and `seesInk` in RoomCore, `settle()` with the cases above,
   `onLive`, `InkFeed` and `LiveDoodleView`. No game has `ink` yet, so a small fixture game drives the tests.
   To measure, the same fixture goes on a separate throwaway Worker with a script as the drawer, since
   merging deploys to production. Read milliseconds per message from Cloudflare's metrics (a Worker's own
   clock stands still while code runs), and check that the room sleeps, before going on.
2. `guessMatches` and "close" in the SDK, with the table above as its tests.
3. The content kind, its validation, and English and Hebrew starter packs.
4. The three safety suite additions, each with a planted mistake it catches (`safety.test.ts`).
5. The game, in one pull request: `scripts/game-registry.test.ts` fails while `games/quick-sketch/` lacks its
   screens, landing entry, previews or copy. Rules, views, bot, safety entry and secrecy test come first, with
   playthroughs at 3, 5 and 8 players and scoring at both paces. Then the screens, `Watch`, previews and copy
   in both languages, with each `design/canvas.json` entry pointed at its preview. A browser test with two
   phones and a TV covers the live drawing, a reload and a late joiner.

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
