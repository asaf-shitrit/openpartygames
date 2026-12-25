# Browser e2e findings

Suite: `e2e/browser` (Playwright + Chromium), run with `CI=true pnpm e2e:browser`.
It drives the real web app (built assets served by `wrangler dev`), the Worker,
the Room Durable Object and a local D1 seeded from `packs/`.

Result: all five specs pass. No reproducible product bug was found; no product
code was changed for the suite.

Specs:

- `join.spec.ts` — the TV creates a room, three phones join the real join/avatar
  flow, and only the VIP sees the start control.
- `real-or-nah.spec.ts` — a full six-fact game through the phone UI, asserted on
  the TV's write/vote/reveal screens and the final scores.
- `imposter.spec.ts` — a full six-word game. The harness reads each phone's own
  word screen to learn who the imposter is, so the crew catches them on purpose
  and every word exercises reveal → last chance → result.
- `reconnect.spec.ts` — a phone reloads mid-game, rejoins by token and keeps
  playing the same fact.
- `vip-controls.spec.ts` — the VIP skips a phase and ends the game.

## One transient stall, not reproduced

During early iteration, three runs stalled when the TV stopped receiving
`state` frames: the client screenshots showed a reveal with a `0:00` timer and a
phone stuck on "Reconnecting…". The Playwright trace recorded
`net::ERR_CONNECTION_REFUSED` for `ws://127.0.0.1:8801/ws/<CODE>` at that point,
i.e. the browser could not reach the local dev server.

At that time a manually started `wrangler dev` on the same port was still
running while `scripts/e2e-setup.mjs` deleted and recreated
`.wrangler/e2e-state` underneath it, so the stall is attributed to that
interference, not to product code. A health poll over a later full run (78
samples, 0 failures) and repeated clean runs of every spec pass, so no
`FINDINGS` entry with a failing assertion is kept.

Artifacts for any future failure land in `test-results/` (screenshot, video and
`trace.zip`; open the trace with `pnpm exec playwright show-trace <path>`).

## Playtest, December 2026: leaving, rejoining and finishing

Added `sketch-phone.spec.ts` (a full Sketch Phone game; it had no browser test) and
`leaving.spec.ts` (a player, the VIP, the no-TV starter or the TV leaving mid-game; the TV
reloading; a phone arriving mid-game and playing the next game). All pass.

Also checked by hand with throwaway specs, all fine: a full Sketch Phone game with one of four
players gone for good (about 2 minutes), a second game after a natural finish, `wrangler dev`
killed and restarted mid-game (every page shows "Reconnecting…" and the game carries on), the
same phone open in two tabs, duplicate names in any case, blank names, over-long names and lies
(cut to the limit), duplicate lies, and a landscape phone.

Findings, open unless marked fixed:

1. **Fixed: a phone that stopped responding without closing its socket held the room up.** The
   Worker answers the client's 25s `ping` without waking the room, and nothing checked when a
   socket last sent one, so a frozen tab or
   a phone whose network dropped (`context.setOffline(true)`) still counted as connected. Every
   phase waited out its full timer, and an Imposter clue turn its whole 120s.
   Now a player nobody has heard from for 70s counts as gone while a game is running
   (`apps/worker/src/silence.ts` explains the limit), and the usual 8s left-player grace follows.
   A frozen speaker holds the table for 53 to 78s, once; later turns skip them until they are
   back. Phases shorter than about a minute can still run to their own end the first time.
   If every player is silent nobody is dropped, and nothing is checked in the lobby.
   Covered by `apps/worker/src/room-hub.silence.test.ts` and, on the real runtime,
   `e2e/api/silence.test.ts`. To freeze a page in Playwright use CDP `Debugger.pause`: in headless
   Chromium `Page.setWebLifecycleState` leaves a visible page's timers running, so it goes on
   pinging and is rightly kept. Not yet tried on real phones: a locked iPhone, a locked Android
   phone, and a phone walking out of Wi-Fi range.
2. **The VIP closing their tab in the lobby leaves nobody able to start a game for 60s.** The
   crown waits out `VIP_GRACE_MS` in the lobby just as it does mid-game, and the TV keeps naming
   the missing VIP. A shorter grace while no game is running would help rooms get going.
3. **The TV cannot be moved to another browser.** Opening `/host/<CODE>` anywhere but the
   browser that created the room shows "This room is hosted on another screen". If the host's
   laptop dies or they switch screens, the room plays on with no TV.
4. **A phone that joined mid-game sees "<VIP> ended the game early · 0 points"** when the VIP
   ends that game, though it never played in it.
