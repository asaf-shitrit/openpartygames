# OpenPartyGames

OpenPartyGames is a free, open-source party game platform. Everyone plays from their phone browser. No app, no account, no login.

Two ways to play, and games say which they support:

- **With a shared screen.** A laptop or a TV runs the show, showing a room code, a QR code and an invite link, and carrying the reveals. Every game works this way.
- **On phones alone.** Every player on their own phone: one starts the room, everyone reads the code out loud to join, and each phone carries the shared stage above that player's own controls. Nothing is passed around or held up.

Either way:

- Players join by scanning the QR code or typing the code, then pick a name and an avatar.
- The first player to join is the VIP and drives the game from their phone, so a shared screen can sit across the room.
- Rooms hold 3 to 8 players either way. Everyone plays; nobody sits out.

Five games so far:

- **Imposter** — everyone gets a secret word on their phone except the imposter, who knows their role and sees a decoy word. Give clues out loud, then vote.
- **Real or Nah** — an obscure fact with a blank. Everyone writes a believable fake answer, then the room votes for the one that's true.
- **Most Likely To** — "Who's most likely to…?" Everyone votes for a friend (or themselves), the room sees who picked whom, and you score by voting with the room.
- **Doodle Bluff** — draw a secret prompt on your phone. Everyone else writes a fake title, then the room votes for the real one.
- **Sketch Phone** — write a phrase. The next player draws it, the next describes the drawing, and so on around the room. The whole chain replays, and the room votes for the link it liked best.

Game content lives in versioned, licensed, rated packs in this repo. Code is AGPL-3.0, packs are CC BY-SA 4.0 by default. See [LICENSE](LICENSE).

## Play

Play now at **[openpartygames.org](https://openpartygames.org)**.

With a shared screen:

1. Open it on a TV or laptop and start a room.
2. Everyone else scans the QR code with their phone, or goes to [openpartygames.org/join](https://openpartygames.org/join) and types the room code.
3. The first player to join picks the game.

On phones alone:

1. Open it on your phone and start a room.
2. Read the room code out loud. Everyone types it in.
3. You started it, so you pick the game. Games that need a shared screen say so, and you can add one later without starting over.

Want your own copy? [Run it locally](#run-it-locally) or [self-host it on Cloudflare](#self-host-on-cloudflare).

## Design

Every screen is designed before it's built. The designs live in [`design/`](design): one `.dc.html` file per screen, placed on pages by [`design/canvas.json`](design/canvas.json). The pictures below are drawn from those files. Click one to see it full size.

![Setup: the TV landing, lobby and game picker, plus the phone join, doodle picker, lobby and VIP controls](design/previews/setup.jpg)

<details>
<summary><strong>Imposter</strong></summary>

![Imposter on the TV and phones: check your phones, clue turns, voting, reveal, last chance and round result](design/previews/imposter.jpg)

</details>

<details>
<summary><strong>Real or Nah</strong></summary>

![Real or Nah on the TV and phones: write lies, vote and reveal](design/previews/real-or-nah.jpg)

</details>

<details>
<summary><strong>Most Likely To</strong></summary>

![Most Likely To on the TV and phones: vote, the reveal, a tie, and your own result](design/previews/most-likely-to.jpg)

</details>

<details>
<summary><strong>Doodle Bluff</strong></summary>

![Doodle Bluff on phones and the TV: draw, write a title, vote, reveal and the gallery](design/previews/doodle-bluff.jpg)

</details>

<details>
<summary><strong>Sketch Phone</strong></summary>

![Sketch Phone on the TV and phones: write, draw, describe, the chain's replay and the favourite link](design/previews/sketch-phone.jpg)

</details>

<details>
<summary><strong>Phones alone</strong></summary>

![Playing without a shared screen: start or join, the lobby, the VIP's game picker, Most Likely To and Imposter on phones only](design/previews/no-tv.jpg)

</details>

<details>
<summary><strong>End of a game and system screens</strong></summary>

![Final scores, the room-full screen, credits, waiting for the next game and reconnecting](design/previews/end-system.jpg)

</details>

After changing a design, run `node scripts/build-design-previews.mjs` to redraw the pictures, and commit them. To see one design on its own at full size, add `--one <artboard>`, e.g. `--one TVRealOrNahReveal`.

## Run it locally

You need Node 24 or newer and pnpm.

```sh
pnpm install
pnpm --filter @opg/worker db:migrate:local
pnpm --filter @opg/worker db:seed:local
pnpm dev
```

Open <http://localhost:5173> on a laptop. On phones on the same network, open the laptop's LAN address (for example `http://192.168.1.42:5173`) and join with the room code from the host screen.

The dev server runs Vite on port 5173 and `wrangler dev` on port 8787; Vite proxies API and WebSocket traffic to the Worker.

## Self-host on Cloudflare

OpenPartyGames runs on Cloudflare Workers, Durable Objects and D1.

1. Create a Cloudflare account if you don't have one.
2. Durable Objects require the Workers Paid plan ($5/month) on most accounts. Free accounts have Durable Object access only on the free tier's limits, which are too low for a room with live timers. Check the current limits and plan before you start.
3. Log in:

   ```sh
   pnpm --filter @opg/worker exec wrangler login
   ```

4. Create the D1 database:

   ```sh
   pnpm --filter @opg/worker exec wrangler d1 create openpartygames
   ```

   Copy the `database_id` from the output into `apps/worker/wrangler.jsonc`, replacing the one checked in for openpartygames.org.

5. Point `routes` in `apps/worker/wrangler.jsonc` at a domain on your Cloudflare account, or delete `routes` to use your `workers.dev` address. Put the same address in the share tags in `apps/web/index.html` and on the share card in `scripts/build-share-images.mjs`, then run `node scripts/build-share-images.mjs` to redraw the card.

6. Apply the migrations to the remote database:

   ```sh
   pnpm --filter @opg/worker exec wrangler d1 migrations apply openpartygames --remote
   ```

7. Seed the content packs. This validates and rebuilds the seed, then loads it into D1:

   ```sh
   node scripts/build-pack-seed.mjs
   pnpm --filter @opg/worker exec wrangler d1 execute openpartygames --remote --file=.wrangler/pack-seed.sql
   ```

8. Set the rate-limit namespace ids in `apps/worker/wrangler.jsonc`. Cloudflare assigns a `namespace_id` per account and binding name; pick two distinct positive integers (the checked-in `1001` and `1002` are placeholders).

9. Set the `DAILY_ROOM_CAP` var in `apps/worker/wrangler.jsonc`. It caps how many rooms the deployment creates per day.

10. Deploy:

    ```sh
    pnpm --filter @opg/worker run deploy
    ```

Deploys restart every Durable Object and drop open sockets. Clients reconnect with their token and get their view back, so players only see a short "Reconnecting…" message.

### What a game costs to run

Cloudflare bills a room's Durable Object only [while it handles something](https://developers.cloudflare.com/durable-objects/platform/pricing/#when-does-a-durable-object-incur-duration-charges): a message, a timer, a phone connecting. Each finished game records an estimate of that time in `match_stats.awake_estimate_ms`. This query shows the average per game next to the 112 GB-s worst case behind `DAILY_ROOM_CAP` (a room awake for a whole 15-minute game):

```sql
SELECT
  game_id,
  COUNT(awake_estimate_ms) AS games_measured,
  SUM(awake_partial) AS games_partial,
  ROUND(AVG(awake_estimate_ms) / 1000.0, 2) AS avg_awake_s,
  ROUND(AVG(awake_estimate_ms) / 1000.0 * 0.128, 3) AS avg_gb_s,
  ROUND(AVG(awake_estimate_ms) / 1000.0 * 0.128 / 112 * 100, 2) AS pct_of_worst_case
FROM match_stats
WHERE completed = 1 AND awake_partial IS NOT NULL
GROUP BY game_id
ORDER BY avg_gb_s DESC;
```

Run it with `pnpm --filter @opg/worker exec wrangler d1 execute openpartygames --remote --command "<query>"`.

Read the result as an estimate:

- **How it's worked out:** the clock time spent handling events, plus 10 ms for each event. A deployed Worker's [clock stands still while code runs](https://developers.cloudflare.com/workers/runtime-apis/performance/), so the 10 ms stands in for running code. It comes from Cloudflare's own pricing example, not from measuring this Worker.
- **Where it reads high:** the 10 ms is probably generous. In local test runs, whole bot games finished in a fraction of the time the estimate gave them.
- **What it misses:** loading the room when it wakes, saving the result at the end, and time in the lobby. Events that change nothing are also lost if the room goes to sleep right after them, so quiet games read low.
- **Partial games:** a restart, such as a deploy, loses part of the count. So does a room that sleeps with nobody connected. Those games have `awake_partial = 1` and no number, and the averages leave them out. Long games are likelier to be partial. Games recorded before this was measured have neither value and are not counted at all.

Before you change the cap, check the estimate against the real bill: the Durable Objects page in the Cloudflare dashboard shows billed duration for all rooms together. Requests are billed separately and are not in this number.

### Cloudflare zone settings

openpartygames.org uses these settings on its Cloudflare zone. They live in the Cloudflare dashboard, not in this repo, so set them by hand on your own domain. All of them fit the free plan.

- **SSL/TLS › Edge Certificates**
  - **Always Use HTTPS:** on. The Worker never redirects to HTTPS itself, so this can't cause a redirect loop.
  - **Minimum TLS Version:** TLS 1.2.
  - **HSTS:** off. Browsers remember it for months, so turn it on only once the domain will stay HTTPS-only.
- **Security › Security rules › Custom rules:** "Block vulnerability scanner probes", with the action **Block** and this expression:

  ```text
  (lower(http.request.uri.path) contains ".php") or (lower(http.request.uri.path) contains "/wp-") or (http.request.uri.path contains "/.env") or (http.request.uri.path contains "/.git") or (lower(http.request.uri.path) contains "/cgi-bin")
  ```

- **Security › Security rules › Rate limiting rules:** "Rate limit API and WebSocket requests per IP". It counts requests per IP that match this expression, and above 100 requests in 10 seconds it blocks that IP for 10 seconds:

  ```text
  (starts_with(http.request.uri.path, "/api/")) or (starts_with(http.request.uri.path, "/ws/"))
  ```

  The limit is high on purpose, because a whole party on one Wi-Fi network shares an IP. It stops floods before they reach the Worker. Behind it, the Worker's `CREATE_LIMITER` and `JOIN_LIMITER` bindings still limit room creation and joins per IP.
- **Security › Settings › Bot fight mode:** off. The free plan can't exempt paths from it, and its challenges can block phones, TV browsers and the WebSocket connection.

The Cloudflare managed ruleset and HTTP DDoS attack protection are always on, including on the free plan.

### Deploy from GitHub Actions

The `deploy` job in `.github/workflows/ci.yml` ships every push to `main` once three jobs pass: `check` (packs, lint, typecheck, tests, CRAP, build), the four sharded `layout` runs, and `smoke` — which creates a room, joins it and plays a round against the real Worker and D1 in about a minute. It applies the D1 migrations, reseeds the packs, deploys the Worker and then checks `/api/health` on the live site. Run the CI workflow by hand from the Actions tab to redeploy.

The browser e2e suite is **not** in that gate: `e2e` runs on pull requests only, because a rebase merge puts the same tree on `main` and `smoke` re-proves it boots rather than replaying seven minutes of browsers. CI also never runs the `pnpm e2e` alias, which would measure the layout suite a second time on top of the sharded `layout` job — it runs `pnpm e2e:api && pnpm e2e:browser` instead.

Migrations run before the new Worker goes live, so a migration must keep working with the version still running.

To turn it on in your fork, do steps 1–9 above, then:

1. Create a Cloudflare account API token with **Workers Scripts › Edit** and **D1 › Edit** on the account, plus **Zone › Read** and **Workers Routes › Edit** on your domain.
2. In your GitHub repository settings, create an environment named `production` and add the token as its `CLOUDFLARE_API_TOKEN` secret.
3. Add your Cloudflare account ID as a repository variable named `CLOUDFLARE_ACCOUNT_ID`. The deploy job is skipped while this variable is missing.
4. Change the site address in the `deploy` job (the environment `url` and the health check) to your domain.

## Project layout

```text
apps/web/             React + Vite app: host stage (TV) and phone UI
apps/worker/          Worker entry, Room Durable Object, D1 migrations, wrangler.jsonc
packages/protocol/    Wire types and parseClientMessage
packages/sdk/         Game SDK types, seeded rng, RoomCore, testing harness
packages/ui/          Doodle Notebook UI kit: tokens, fonts, components, avatars
games/imposter/       Imposter rules and Host/Phone UI
games/real-or-nah/    Real or Nah rules and Host/Phone UI
games/most-likely-to/ Most Likely To rules and Host/Phone UI
games/doodle-bluff/   Doodle Bluff rules and Host/Phone UI
packs/imposter/       word-pair packs (JSON)
packs/real-or-nah/    fact packs (JSON)
packs/most-likely-to/ superlative prompt packs (JSON)
packs/doodle-bluff/   drawing-prompt packs (JSON)
design/               screen designs (.dc.html), their canvas layout and rendered previews
scripts/              pack validation, pack seed, pack submission, icons, share card and design previews
```

## Quality gates

Every change must pass `pnpm check`, which runs:

- `pnpm validate:packs` — pack JSON is valid, licensed and complete
- `pnpm lint` — Oxlint, type-aware, with the anti-slop plugin; warnings fail
- `pnpm typecheck` — every workspace
- `pnpm test` — Vitest, one project per workspace, including bot playthroughs
- `pnpm crap` — CRAP score at most 8 per function
- `pnpm build` — the web bundle

Plus `pnpm e2e:layout`, which CI runs on every push: it renders every game screen from its
previews at three phone sizes and on the 1920x1080 TV, in English and Hebrew, and fails if
anything readable crosses the screen edge, an action sits where nobody can reach it, a control
is covered, or text drops below the 16px phone / 28px TV floor.

`pnpm e2e:browser` also writes the one-minute record. It counts the screens, taps and typed
fields between the landing page and the first game phase, for a starter and a joiner, with and
without a TV, and stores the numbers in [e2e/browser/one-minute/](e2e/browser/one-minute/).
The suite reports these numbers and never fails on them, so a change that adds a step shows up
as a diff in those files instead of passing unseen.

## Accessibility

Everyone plays from the phone in their pocket, so the phone is where the bar is set. What the
project holds itself to, from [intent/0001-platform-mvp.md](intent/0001-platform-mvp.md):

- **WCAG 2.2 AA contrast on phones.** Running text meets 4.5:1, large text and graphics 3:1.
  The layout suite measures it on every screen, in both languages, on every push.
- **Nothing is said with colour alone.** A colour always arrives with an icon or with words.
- **Large text on the host screen**, at least 28px at 1920x1080, and at least 16px on phones.
- **Tap targets of at least 44px**, with nothing covering them and nothing past the fold on a
  screen that does not scroll.
- **Reduced motion is respected**, and every audio cue has a visual equivalent.

- **Text survives 200% zoom on phones.** Every phone screen is measured again with the text
  doubled, in both languages, and has to keep its words on the screen and its buttons tappable.

One honest boundary, recorded rather than implied:

- **The host screen is out of scope for zoom.** It is a fixed 1920x1080 canvas scaled to a TV
  across the room, not a page anyone sets their own text size on.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Content packs can be submitted without touching git, through a GitHub issue form.

- Roadmap: [ROADMAP.md](ROADMAP.md)
- Code license: [LICENSE](LICENSE) (AGPL-3.0)
- Pack license: CC BY-SA 4.0 by default, declared per pack
- Code of conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## Donations

OpenPartyGames is always free to play. There are no ads and no paywalled games. Donations go through GitHub Sponsors: [GITHUB SPONSORS URL]
