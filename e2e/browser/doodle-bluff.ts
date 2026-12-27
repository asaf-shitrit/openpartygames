// Play-through driving for one full Doodle Bluff game through the real phone UI. Every drawing
// but one goes through the "Can't draw? Send a squiggle" escape, so the suite stays fast and
// deterministic; one drawing is made for real with page.mouse so the pointer path, the chunk
// upload and the canvas are actually exercised. The reveal phase has no player action (it only
// ever advances on its 12s deadline), so the VIP's "Skip this part" control stands in for a fake
// clock here, the way e2e/api/room.test.ts's playDoodleBluff uses a "skip-phase" message on
// "reveal" and "gallery". The draw, title and vote phases all advance the moment every connected
// player has acted (games/doodle-bluff/src/index.ts's advanceDrawIfReady / advanceTitleIfReady /
// advanceVoteIfReady), so driving every phone keeps this from ever depending on a deadline.
import { expect, type Browser, type Page } from "@playwright/test";
import { assertLayout, expectPainted } from "./layout-check";
import { shownCount } from "../../games/doodle-bluff/src/state";
import { joinPhone, newPhonePage, repeat, type Phone } from "./harness";

// Three phones play here, so each is dealt two drawings (drawingsPerPlayer in
// games/doodle-bluff/src/state.ts; a room of six or more gets one). Both stay mounted at once
// (games/doodle-bluff/src/ui/PhoneDraw.tsx hides the inactive one with CSS, not by unmounting
// it), so every canvas lookup below is scoped to the one that is actually on screen.
function activeCanvas(page: Page) {
  return page.locator("canvas:visible");
}

async function drawStroke(page: Page): Promise<void> {
  const canvas = activeCanvas(page);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("doodle pad canvas has no bounding box");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 70, cy - 70);
  await page.mouse.down();
  await page.mouse.move(cx, cy - 20, { steps: 6 });
  await page.mouse.move(cx + 70, cy + 60, { steps: 6 });
  await page.mouse.up();
}

async function squiggleActive(page: Page): Promise<void> {
  await page.getByRole("button", { name: /Can.t draw\? Send a squiggle/ }).click();
}

async function nextDrawing(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Drawing 2", exact: true }).click();
}

/** The artist's first drawing, made for real with the mouse; the second, squiggled. */
async function drawForReal(page: Page): Promise<void> {
  await expect(activeCanvas(page)).toBeVisible({ timeout: 45_000 });
  await assertLayout(page, "phone", "doodle-bluff drawing (artist)");
  await drawStroke(page);
  await page.getByRole("button", { name: "I'm done with this one" }).click();
  await nextDrawing(page);
  await squiggleActive(page);
}

/** Both of a phone's drawings, squiggled — the fast path most players take. */
async function squiggleBoth(page: Page): Promise<void> {
  await expect(activeCanvas(page)).toBeVisible({ timeout: 45_000 });
  await assertLayout(page, "phone", "doodle-bluff drawing (squiggle)");
  await squiggleActive(page);
  await nextDrawing(page);
  await squiggleActive(page);
}

/** Draws every drawing in the game: one for real, the rest as squiggles. */
export async function playDoodleDraw(tv: Page, phones: Phone[]): Promise<void> {
  await expect(tv.getByText("Everyone is drawing")).toBeVisible({ timeout: 45_000 });
  await assertLayout(tv, "tv", "doodle-bluff draw phase (tv)");
  await expectPainted(tv.getByText("Everyone is drawing"), "the TV draw phase heading");
  const [artist, ...rest] = phones;
  if (artist === undefined) throw new Error("no phones to draw with");
  await drawForReal(artist.page);
  await Promise.all(rest.map((phone) => squiggleBoth(phone.page)));
  await expect(tv.getByText("Who's written")).toBeVisible({ timeout: 45_000 });
}

function titleBy(phone: Phone): string {
  return `lie from ${phone.name}`;
}

async function titleIfNotArtist(phone: Phone): Promise<void> {
  await expect(
    phone.page.getByText("Give it a good lie").or(phone.page.getByText("Your drawing — sit tight")),
  ).toBeVisible({ timeout: 45_000 });
  await assertLayout(phone.page, "phone", `doodle-bluff title phase (${phone.name})`);
  if (await phone.page.getByText("Your drawing — sit tight").isVisible()) return;
  await phone.page.getByLabel("Your title").fill(titleBy(phone));
  await phone.page.getByRole("button", { name: "Submit title" }).click();
}

/** Waits for this phone's side of the vote, and says whether the drawing is its own. */
async function isArtistOfVote(phone: Phone): Promise<boolean> {
  const favourite = phone.page.getByText("Pick your favourite");
  await expect(phone.page.getByText("Which title is real?").or(favourite)).toBeVisible({ timeout: 45_000 });
  await assertLayout(phone.page, "phone", `doodle-bluff vote phase (${phone.name})`);
  return favourite.isVisible();
}

async function lockVote(phone: Phone): Promise<void> {
  await phone.page.locator("button[aria-pressed]").first().click();
  await phone.page.getByRole("button", { name: "Lock in" }).click();
}

/** The artist leaves their pick, which is optional and holds nothing up. */
async function voteWithNoPick(_tv: Page, phones: Phone[]): Promise<void> {
  await Promise.all(
    phones.map(async (phone) => {
      if (!(await isArtistOfVote(phone))) await lockVote(phone);
    }),
  );
}

/** Any words that would give the artist's pick away. */
const PICK_WORDS = /Artist's Pick|artist's stamp|favourite/i;

async function expectNoPickShown(pages: Page[]): Promise<void> {
  await Promise.all(pages.map((page) => expect(page.getByText(PICK_WORDS)).toHaveCount(0)));
}

interface VoteCast {
  artist: Phone;
  /** The non-artist whose title gets picked. */
  author: Phone;
  /** Every other non-artist. */
  rest: Phone[];
}

async function castOfVote(phones: Phone[]): Promise<VoteCast> {
  const sides = await Promise.all(phones.map(async (phone) => ({ phone, isArtist: await isArtistOfVote(phone) })));
  const artist = sides.find((side) => side.isArtist)?.phone;
  const [author, ...rest] = sides.filter((side) => !side.isArtist).map((side) => side.phone);
  if (artist === undefined || author === undefined) throw new Error("expected an artist and voters");
  return { artist, author, rest };
}

/**
 * The artist picks the author's title. The pick has to land before the last vote, which takes the
 * artist's ballot away, so the votes wait for it.
 */
async function voteWithPick(tv: Page, phones: Phone[]): Promise<void> {
  const cast = await castOfVote(phones);
  const { artist, author, rest } = cast;
  await artist.page.locator("button[aria-pressed]").filter({ hasText: titleBy(author) }).click();
  await artist.page.getByRole("button", { name: "Lock in" }).click();
  await expect(artist.page.getByText("Pick locked in")).toBeVisible();
  await expect(artist.page.getByText(titleBy(author), { exact: true })).toBeVisible();
  await assertLayout(artist.page, "phone", "doodle-bluff artist's pick locked in");

  // The room sends this vote out after the pick, so by the time it shows, a leaked pick would too.
  await lockVote(author);
  await expect(tv.getByText(`1 of ${rest.length + 1} voted`)).toBeVisible();
  await expect(author.page.getByText("Vote locked in")).toBeVisible();
  await expectNoPickShown([tv, author.page, ...rest.map((phone) => phone.page)]);

  await Promise.all(rest.map((phone) => lockVote(phone)));
  await expectPickRevealed(tv, cast);
}

/** The TV stamps the picked title and nothing else; of the phones, only its author's says so. */
async function expectPickRevealed(tv: Page, { artist, author, rest }: VoteCast): Promise<void> {
  await expect(tv.getByText("Let's see who fooled who")).toBeVisible({ timeout: 45_000 });
  const pickedLie = tv.getByText(titleBy(author), { exact: true }).locator("..");
  await expect(pickedLie.getByText("Artist's Pick", { exact: true })).toBeVisible();

  // Results land after every lie is on the TV, so the count below covers all of them.
  const others = [artist, ...rest].map((phone) => phone.page);
  await expectResults([author.page, ...others]);
  await Promise.all([
    expect(author.page.getByText("Artist's Pick", { exact: true })).toBeVisible(),
    expect(author.page.getByText("Your title got the artist's stamp.")).toBeVisible(),
    assertLayout(author.page, "phone", "doodle-bluff reveal of a picked title (its author)"),
    expect(tv.getByText("Artist's Pick", { exact: true })).toHaveCount(1),
    expectNoPickShown(others),
  ]);
  // A stamp also goes away when the reveal ends, so "none" only counts if the results are still up.
  await expectResults(others);
}

/** Each phone's own result is up, which is how the reveal ends for a player. */
async function expectResults(pages: Page[]): Promise<void> {
  await Promise.all(pages.map((page) => expect(page.getByText(/ total$/)).toBeVisible()));
}

/** One drawing's title, vote and reveal: everyone but its artist writes and votes, then the VIP
 * skips the reveal instead of waiting out its fixed 12s deadline. */
async function playRound(tv: Page, phones: Phone[], vip: Phone, vote: typeof voteWithPick): Promise<void> {
  await expect(tv.getByText("Who's written")).toBeVisible({ timeout: 45_000 });
  await assertLayout(tv, "tv", "doodle-bluff title phase (tv)");
  await expectPainted(tv.getByText("Who's written"), "the TV title phase heading");
  await Promise.all(phones.map((phone) => titleIfNotArtist(phone)));
  await expect(tv.getByText("Which title is real?")).toBeVisible({ timeout: 45_000 });
  await assertLayout(tv, "tv", "doodle-bluff vote phase (tv)");
  await vote(tv, phones);
  await expect(tv.getByText("Let's see who fooled who")).toBeVisible({ timeout: 45_000 });
  await assertLayout(tv, "tv", "doodle-bluff reveal phase (tv)");
  await vip.page.getByRole("button", { name: "Skip this part" }).click();
}

/** Draws every drawing, then plays every round through to the gallery. Only the first has an
 * artist's pick: watching it land takes most of a reveal, which the other rounds skip. */
export async function playDoodleBluff(tv: Page, phones: Phone[], vip: Phone): Promise<void> {
  await playDoodleDraw(tv, phones);
  await playRound(tv, phones, vip, voteWithPick);
  await repeat(shownCount(phones.length) - 1, () => playRound(tv, phones, vip, voteWithNoPick));
  await expect(tv.getByText("The gallery — gone after tonight")).toBeVisible({ timeout: 45_000 });
  await assertLayout(tv, "tv", "doodle-bluff gallery (tv)");
}

/** Draws one real stroke on the active pad, for a test that then reloads to prove the
 * sessionStorage mirror. */
export async function drawOneStroke(page: Page): Promise<void> {
  await expect(activeCanvas(page)).toBeVisible({ timeout: 45_000 });
  await drawStroke(page);
}

/** A local wrangler dev + Durable Object round-trips a "strokes" action fast enough that, by the
 * time a real reload has fetched the page and reconnected, the server has usually already acked
 * it — which would pass this phone's own local race every time and prove nothing about the
 * mirror. Routing the WebSocket lets the test drop that one action before it ever reaches the
 * server, standing in for the dropped-send a flaky mobile network would cause for real
 * (plan/0003-doodle-bluff.md, "The phone drawing pad", D6): the mirror is all that's left to
 * survive the reload. Everything else — join, avatar pick, other actions — still round-trips.
 */
async function joinDrawer(browser: Browser, code: string, name: string): Promise<Phone> {
  const { context, page } = await newPhonePage(browser);
  await page.routeWebSocket(/\/ws\//, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      if (message.toString().includes('"type":"strokes"')) return;
      server.send(message);
    });
  });
  await page.goto(`/${code}`);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join" }).click();
  await page.getByRole("button", { name: "That's me" }).click();
  await expect(
    page.getByText("You're in!").or(page.getByText("You're the VIP")),
  ).toBeVisible();
  return { name, context, page };
}

/** Joins the drawer (its "strokes" action never reaches the server) plus the rest of the room. */
export async function joinPhonesForReloadTest(
  browser: Browser,
  tv: Page,
  code: string,
  names: string[],
): Promise<Phone[]> {
  const [drawerName, ...rest] = names;
  if (drawerName === undefined) throw new Error("no names to join");
  const phones = await Promise.all([
    joinDrawer(browser, code, drawerName),
    ...rest.map((name) => joinPhone(browser, code, name)),
  ]);
  await expect(tv.getByText("Who's here")).toBeVisible();
  await Promise.all(
    names.map((name) => expect(tv.getByText(name, { exact: true }).first()).toBeVisible()),
  );
  return phones;
}
